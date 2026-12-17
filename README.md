<p align="center"><img src="assets/gap-trap.png" alt="gap-trap logo: a net catching code puzzle pieces" width="200"></p>

# gap-trap

Turns vibe coding into high quality code. Complements SDD if you are using it (think of it as the inner loop within)

## The problem

An agent writes most of your code. It is fast, so you stop reading
every diff. Quality drifts, and you find out when something breaks.

The drift looks the same in every codebase. The agent writes a helper
that already exists. It crosses a layer boundary because the shortcut
compiled. It writes a test that asserts the code ran, not that it did
the right thing. It follows a rule in your instructions file for a
week and then forgets it.

Nothing stops any of this. The rules are text, and the only thing that
reads them is the agent that breaks them.

## What gap-trap does

Run it once in a repository. It reads the code, writes the rules that
fit that codebase, and adds a gate for each rule. A gate is a check that
fails the commit or the CI run when the rule is broken. The agent cannot
skip a gate once the CI jobs are required checks in branch protection;
setup's report lists the jobs to require.

It sets up six things:

| | What it is |
|---|---|
| **Contracts** | One entry per part of the code that has one right way to do things (HTTP, logging, settings, auth). Each says what to use, what never to use, and which check finds bypasses. |
| **Proven red** | A CI job that runs every new test against the old code and fails when the test passes there. A test that cannot fail proves nothing. |
| **Ratchets** | Counts of known problems, such as the lint backlog or files over 400 lines. They may go down, never up. |
| **Playbooks** | The facts the project learned the hard way, written down so the next session does not learn them again. |
| **Stop gate** | A harness hook that runs the gates covering the change when the agent tries to end its turn, and sends it back to work while one is red. |
| **Tamper gate** | Fails a change that edits gates, baselines, or instruction files, deletes or skips tests, or drops assertions, unless a code owner approves. Without it an agent can make any other gate pass by weakening it. |

Setup also offers to install [slop-mop](https://github.com/pliablepixels/slop-mop),
a separate skill, so the agent's docs, commit messages, and PR bodies read
like a person wrote them. It asks first, because the install puts a
second skill in `~/.agents/skills` (one copy, linked for Claude Code),
outside the repository. If you
say no, rule P10 still covers prose. A harness loads its skills when the
session starts, so slop-mop applies from the session after the one that
installs it.

Works with any language. Node and Python repos get gates inside their
test suite; everything else (Go, Rust, Java, Ruby, .NET, PHP, Swift, C++)
gets shell versions that need only git, grep, awk, and your test command.

**IMPORTANT**: Validate the rules/contracts that are generated. This is where it is important to review thoroughly so you start with a strong foundation.

## Install

With the [skills](https://github.com/vercel-labs/skills) CLI:

```
npx skills add "pliablepixels/gap-trap#stable"
```

`stable` is the latest [release](https://github.com/pliablepixels/gap-trap/releases);
[CHANGELOG.md](CHANGELOG.md) lists them all. Without `#stable` you get
`main`, which holds work that is not released yet.

Or by hand. Keep one copy in `~/.agents/skills`, which Codex reads, and
link it for Claude Code, which reads `~/.claude/skills`. The skills CLI
lays it out the same way:

```
git clone -b stable https://github.com/pliablepixels/gap-trap.git
mkdir -p ~/.agents/skills ~/.claude/skills
cp -r gap-trap/gap-trap ~/.agents/skills/
ln -s ../../.agents/skills/gap-trap ~/.claude/skills/gap-trap
```

The skill runs on the top coding model of the harness (Opus or better in
Claude Code, the frontier coding model at high reasoning in Codex) and
stops on anything smaller. Choosing the wrong contracts costs every later
session.

## Update

From inside a session:

```
/gap-trap update
```

It updates three things and asks no questions:

1. The installed skill. It lists the commits your copy lacks and
   installs the latest release, which applies from your next session.
   A copy newer than that release, taken from `main`, stays as it is.
   A copy with your own changes is saved to `~/.gap-trap-backup` first.
2. slop-mop, when it is installed. Your `personal.md` stays as it is.
3. The repository you run it in, when that has the framework. It opens a
   PR that adds the gate scripts you lack and replaces the old ones. Your
   settings live in `scripts/gap-trap.conf`, which an update never
   overwrites; the first update moves them there. A script you edited
   beyond its settings is merged instead. You decide whether to merge the PR.

`sh ~/.claude/skills/gap-trap/update.sh` does only the first from a
shell, and `--check` says whether an update waits. Set
`GT_UPDATE_REF=main` for unreleased work, or `GT_UPDATE_REF=<tag>` to go
to a given release.

With the skills CLI:

```
npx skills update gap-trap
```

This follows the branch you installed from. If you installed without
`#stable`, it installs `main`; run the install command above once to switch.

For a hand install, pull the clone and replace the copy, so files
removed upstream do not linger:

```
git -C gap-trap pull
rm -rf ~/.agents/skills/gap-trap
cp -r gap-trap/gap-trap ~/.agents/skills/
```

`npx skills` and a hand install update only the skill. The repository's
gates change when you run `/gap-trap update` in it.

## Run

In the repository you want to set up:

```
/gap-trap setup
```

Codex invokes the same skill as `$gap-trap setup`.

The skill reads the repo, shows you a short plan (contracts, gates,
commands), asks about anything it could not settle, then writes the
files, proves each gate red, and commits. It does not push. At the end
it asks whether to check the repo against the new framework. On yes, it
lists the existing violations by contract and rule and changes nothing.

To have an agent build something end to end:

```
/gap-trap build "let users export their saved searches as CSV"
```

It turns the request into acceptance lines with IDs, asks one round of
questions only where the answer changes what gets built, writes a
failing test per line, implements, runs the gates, and has an agent
that did not write the code review it. Then it opens a PR and queues auto-merge
for a low-risk change. Anything touching gates, dependencies, or paths
you mark as human-only gets a `needs-human` label instead.

It does only the steps the change needs. `scripts/scope.sh` reads the
diff and prints each step as run or skipped:

| Change | What runs |
|---|---|
| docs only | the edit, the stop gate, a PR. The stop gate runs only the instruction gate when `GT_DOCS_GATES_CMD` is set in `scripts/gap-trap.conf`, as setup does, and the full gates when it is not |
| small (up to 5 code files and 150 lines, both adjustable) | the test and the code in one commit, the stop gate, one reviewer, a PR. No issue and no plan. CI runs the other gates when your branch protection requires them |
| anything else | an issue, a plan, every gate before the PR, two reviewers |

In Claude Code a workflow script runs the steps, so `/workflows`
shows each one live and the agent that wrote the code does not brief
its own reviewers. In Codex and other harnesses the agent follows the
same steps from `reference/build.md`.

A second review and a fixer inside GitHub Actions
(`templates/gates/agent-loop.yml`) are optional. They need an API key
and a push token as repo secrets; nothing else does.

To review a pull request someone else wrote:

```
/gap-trap review 123
```

It fetches the PR into a worktree, runs the gates over it, and gets the
same two reviews. It shows you a verdict, each gate's result, and the
findings, and posts a comment only when you ask. It never fixes, pushes,
or merges. On a fork PR it runs only the gates that read the diff,
because the others run the PR's tests on your machine.

To skip the mode name on each request:

```
/gap-trap on
```

From then on, in that clone, a prompt that asks for a change runs as
`build` and a prompt that asks for a look at a PR runs as `review`. A
question still gets a plain answer. `/gap-trap off` ends it. In Claude
Code a prompt hook does this (`scripts/auto.sh`); the model still
decides whether a prompt asks for a change or asks a question, and it
says which it picked. Codex has no prompt hook there, so the agent
checks the setting itself from rule P11, which is less reliable.

To see where things stand:

```
/gap-trap status
```

It prints whether `on` is set in this clone, which gate scripts this
repository lacks or has an old copy of, whether a refine is due, and
whether GitHub has a newer gap-trap or slop-mop. A
copy you edited is reported as changed, not as out of date. It changes
nothing.

Later, when `status` says `refine: due`, or after an incident. It is due
when, since the last refine, one part of the code had five fixes, the repo
had 20 in all, or the run ledger has five runs with a red gate:

```
/gap-trap refine
```

This looks for rules without gates, contracts that name code that no
longer exists, and lessons in the commit history nobody wrote down. It
also reads the run ledger: the stop gate records what it blocked in any
session, and every build and review run records the gates that went red and
what its reviews found, including defects fixed before
merge, which no commit shows. A kind of finding that keeps coming back
becomes a gate. It proposes one PR.

## Where it comes from

The framework is the one [zmNinjaNg](https://github.com/ZoneMinder/zmNinjaNg)
runs on. Agents write most of its code and no one reads the diffs line
by line. Chapter 14 of its developer guide,
[Agent development model](https://zmninjang.readthedocs.io/en/latest/developer-guide/14-agent-development-model.html),
is the inspiration for gap-trap. It explains rules, contracts, and
gates, and follows one feature from spec to merge.

## What it costs

The origin repo's full gate set (4,400 unit tests, a build, three lints)
runs in about a minute locally. The instruction gate adds about a second.
Proven red runs in CI. A `full` build also runs it locally before the PR,
and so does a `small` one when CI does not require the gate jobs.

## Release

For the maintainer. `main` holds work in progress, and a release is what
users get. From a clean, pushed `main`:

```
scripts/make_release.sh
```

It suggests a version from the commits since the last release and asks you
to pick one. Then it waits for green CI on that commit, shows the notes, and
asks before it publishes. On yes it commits `CHANGELOG.md`, pushes the tag,
publishes the GitHub release, and moves `stable` to the tag.

| Bump | When |
|---|---|
| patch | fixes only |
| minor | new or changed gates or modes |
| major | a repo needs manual work after the update |

```
scripts/make_release.sh minor --yes   # no prompts
scripts/make_release.sh --dry-run     # print the version and notes, change nothing
```

If it stops after the tag was made, run it again and it finishes that
release.

## Layout

```
gap-trap/
  SKILL.md          the skill: model gate, setup, build, review, refine, update, on/off
  update.sh         replaces an installed copy with the one on GitHub
  sync-gates.sh     adds and merges gate scripts in the repository you run it in
  status.sh         auto mode on or off, and whether gap-trap or slop-mop has an update
  reference/        the framework, discovery, gates, build, review, refine
  templates/        AGENTS.md, AGENTS.project.md, playbooks, gate scripts
  workflows/        build.js and review.js, the Claude Code workflows for those modes
```

## License

MIT.
