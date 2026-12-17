---
name: gap-trap
description: Use when asked to set up, install, or refine an agent quality framework in a repository (rules with gates, architecture contracts, proven-red tests, ratchets, playbooks), to build a feature or fix from a stated intent through those gates to a merged PR, to review someone else's pull request with those gates, to update the gap-trap skill itself, or when the user says "gap-trap", "gap-trap setup", "gap-trap build", "gap-trap review", "gap-trap refine", "gap-trap update", "gap-trap on", "gap-trap off", "gap-trap status", "gate the rules", or "make the agents' code match the rules".
---

# gap-trap

Sets up a quality framework for repositories where agents write most of
the code. Every rule the agents follow has a gate that fails a commit, a
push, or a CI run when the rule breaks. A rule a script could check but
that names no gate is a defect. The framework is the one described in
`reference/framework.md`; read it before either mode.

`update` replaces this skill with the latest release from GitHub,
`on` / `off` make plain requests run as `build` or `review`, and
`status` shows which of those is set and whether an update waits; they
are the last three sections here and are not among the four modes below.

Four modes: `setup` builds the framework in a repo that has none.
`build "<intent>"` takes what the user wants to a merged PR through the
gates. `review <PR>` runs the gates and the two reviews over a PR someone
else wrote, and reports. `refine` audits a repo that has it and proposes the next rules and
gates from what broke. Bare `gap-trap` with no keyword means `setup` when the
repo has no `AGENTS.project.md`, otherwise `refine`. A hand-written
`AGENTS.md` or `CLAUDE.md` on its own is input to setup, not a sign the
framework exists.

## Model gate

This skill runs on the top coding model of your harness: in Claude Code,
Opus or a more capable model (Opus 4.8 or newer, Opus 5, Fable, Mythos);
in Codex, the frontier coding model at high or xhigh reasoning effort.
Discovery decides which parts of a codebase get a contract, and a wrong
contract costs every later session. Your system prompt names your model.

If it is a cheaper or faster tier (Sonnet, Haiku, a mini model, or low
reasoning effort), stop. Read nothing, write nothing. Say exactly this
and end the turn:

> gap-trap runs on the top coding model of this harness. You are on
> <model name>. Switch with `/model`, then run gap-trap again.

Do not dispatch stronger subagents from a weaker orchestrator, start
"the easy parts", or offer a lighter version. `update`, `on`, `off`, and
`status` are exempt, except `update` step 3, which adapts gates: on a
smaller model do steps 1, 2, and 4 and say the repo still needs step 3.

## setup

1. **Discover.** Follow `reference/discovery.md`. It produces a plan
   file in your scratch directory: stack, commands, CI provider,
   contract candidates with real symbol names, the first domain facts
   from history (the revert probe runs at any commit count), and one
   row per rule found in an existing instruction file with where it
   goes and what gates it.
2. **Confirm once.** Show the plan as a short list: the contracts you
   will write (at most six), the gates you will add, the test and lint
   commands you found, the migrated-rules table, and the slop-mop
   question from step 3. A build, type check, or
   lint that is already red is the first item: setup fixes only what
   its own gate files need (a missing type package, a lockfile) and
   records the rest as a ratchet count or an out-of-scope entry. Name
   the cause of each red before recording it: reproduce it, read the
   failure, and say what is broken. A failure that names an environment
   variable can still be a code defect. In one trial, seven tests
   failing with `Environment variable not found: DATABASE_URL` were a
   Prisma mock loaded after the module under test, not a missing `.env`;
   recording that as an environment gap would have buried the bug and
   the contract that prevents it. Ask one round of questions, only about
   what discovery could not settle. Then proceed.
3. **Offer slop-mop.** slop-mop is a separate skill that holds the
   prose rules. Setup installs it only when the user says yes in the
   confirm step. When `~/.agents/skills/slop-mop` or
   `~/.claude/skills/slop-mop` already exists, there is nothing to ask. Otherwise the confirm step asks one
   question. It names the source,
   `https://github.com/pliablepixels/slop-mop`, and says that the install
   puts a second skill in the user's skills directory, outside this
   repo, where every later session loads it. On yes, `git clone` that
   repo into your scratch directory and copy `slop-mop/slop-mop` to
   `~/.agents/skills/slop-mop`, the one directory every harness can
   share, and nowhere else. Codex reads that directory. Claude Code
   reads only `~/.claude/skills`, so there also run
   `ln -s ../../.agents/skills/slop-mop ~/.claude/skills/slop-mop`.
   Never write a second copy. On no, or with no answer, install nothing: P10 in
   `AGENTS.md` carries the prose rule, and the report gives the two
   commands so the user can install it later. It is never vendored into
   the repo. A harness loads its skill list when the session starts, so
   a skill installed here is not available to the run that installed
   it: write this run's prose from P10, and tell the user in the report
   that slop-mop applies from their next session.
4. **Write the instruction files** from `templates/`. `AGENTS.md` and
   `agents/generic/agent-workflows.md` are copied unchanged, with one
   exception: a rule whose gate cannot exist in this repo (I3's
   accessibility lint and C3's locales in a repo with no UI) gets its
   `Gate:` clause replaced by `Gate: n/a, no <thing> in this repo`.
   Nothing else in `AGENTS.md` changes. `AGENTS.project.md`,
   `CLAUDE.md`, and `agents/project/` are filled from the plan; drop the
   UI and end-to-end lines and `{{E2E_CMD}}` when the repo has no UI, and
   delete every placeholder you cannot fill with a verified value.
   Contracts name real symbols only. Existing instruction files
   (`AGENTS.md`, `CLAUDE.md`, `.cursorrules`,
   `.github/copilot-instructions.md`, `CONTRIBUTING.md`) are migrated
   from the plan's migrated-rules table, one row at a time: a contract
   row becomes a contract block, a rule row becomes a project rule with
   its gate name or `Gate: review`, a playbook row goes verbatim into
   the named `agents/project/` file, a command row fills the
   verification block, and a duplicate or dropped row is left out. No
   rule is dropped silently; the confirm step showed the table. A file
   whose name a template owns (`AGENTS.md`, `CLAUDE.md`) is replaced by
   that template. Any other instruction file (`.cursorrules`,
   `.github/copilot-instructions.md`) becomes a one-line pointer to
   `AGENTS.md`, so the agent that reads it lands on the rules instead of
   a stale copy. `CONTRIBUTING.md` stays where it is. The user sees the
   diff.
5. **Write the gates** from `reference/gates.md`, in the repo's own test
   runner and CI provider: the instruction gate, proven red, the PR body
   check, the acceptance trace, the dependency gate, the docs gate, the
   scope script (`GT_HUMAN_PATHS` comes from discovery's risky modules), the run ledger script, the auto script with its prompt hook
   from `templates/claude-settings.json`, the tamper gate with
   `CODEOWNERS` lines for its protected paths (the maintainer's login from
   `gh api user --jq .login`), the flake check, the stop gate wired
   through `templates/claude-settings.json` into `.claude/settings.json`
   (merged into an existing file, never replacing it), the ratchet (always, seeded with the counters the repo
   supports: files over the C2 length, lint problems per rule when a
   linter runs, each contract Never clause that has violations today,
   and, whenever the repo has tests, test files that mock its own modules
   and assertions that only prove existence, even at a count of 0, because
   C6 and the testing playbook name those two),
   and the mutation smoke when discovery named a risky module (auth, a
   parser, the API client); otherwise refine adds it after the first
   fix chain. When discovery found a way to run the app, write
   `agents/project/runtime.md` and the `up|url|logs|down` script it names;
   otherwise leave it out and list it in the report. On GitHub, turn on
   secret scanning and CodeQL default setup (gates.md, Security scanning)
   and "Allow auto-merge". Add `templates/gates/agent-loop.yml` only when
   the user asked in the confirm step for the review and the fixer to run
   inside CI as well; it needs two secrets, and the report lists them.
   Create the labels with
   `gh label create needs-human --force` and
   `gh label create gate-change-approved --force`, and set the
   `GT_APPROVERS` repo variable to the maintainer's login (`gh variable
   set GT_APPROVERS --body <login>`). On Node add a `gates:fast` script
   (instruction gate, ratchet, type check) for the stop gate. The stack table there picks the reference: native ports
   for Node and Python, shell references that need only git, grep, and
   awk for every other language. Set the instruction gate's word budget
   at the current count plus half, rounded up to the next 500. Copy
   `templates/gates/gap-trap.conf` to `scripts/` and put every setting of
   the `.sh` gates in it: the `ADAPT` values, the commands, and
   `GT_DOCS_GATES_CMD` (the instruction gate alone). Leave the `.sh` files
   as they came, so an update replaces them with nothing to merge. The
   `.mjs`, `.py`, and `.ts` ports are adapted in place. Last, run
   `sh <this skill's directory>/sync-gates.sh --record` and commit
   `scripts/.gap-trap-gates` with the gates, so a later update merges
   from the versions you copied.
6. **Prove each gate red** with a scratch violation, remove the
   violation, run the repo's full test command, and commit one logical
   change per commit, in this order: the instruction files with the gate
   that checks them; one commit per gate after that (ratchet, proven
   red, mutation smoke, PR body check); the combined gate command and
   the pre-commit hook; CI last. One commit holding the whole framework
   hides which gate was proven red against what, and leaves nothing to
   revert on its own. The stop gate, the harness settings, and the agent
   loop are one commit each, after the gates they run. Do not push unless asked.
7. **Report** what was written, the instruction word count against the
   budget, which contracts say `Gate: review` and why, whether this run
   installed slop-mop and so it applies from the next session (or the
   commands to install it, when the user said no), the CI jobs to make
   required in branch protection (every pull request job this run wrote,
   by its job name: `gates`, `proven-red`, `pr-acceptance`,
   `dependencies`, `docs`, `tamper`, and `review` with the agent loop),
   which of them discovery found already required, and code-owner review
   for `tamper`; say that the user sets these after the workflow's first
   run on GitHub, and that until then a red job does not block a merge
   and a `build` run's auto-merge has no check to wait for, any
   always-loaded file outside the repo whose prose style conflicts with
   the repo's (`~/.codex/AGENTS.md`, `~/.claude/CLAUDE.md`, a terse or
   compressed house style): name the file, and say that the repo's rule
   governs repo prose. End with the one next step: run `gap-trap refine`
   after the first incident or in a month.
8. **Offer a check.** End the report with one question: check the repo
   against the new framework now? On no, stop. On yes, change no files
   and list, grouped by contract or rule ID:
   - each ratchet counter, its count, and the file and line behind each
     unit of it;
   - each `Gate: review` contract: read the code its `Path:` and
     `Never:` lines cover and list suspected violations with file and
     line, marked unverified because no gate checks them;
   - the red build, type check, or lint items recorded in step 2.
   Fix nothing in this pass. A fix the user picks is its own commit,
   and a fix that lowers a count reruns the ratchet with `--update`.

Instruction files are read by agents. Write them as terse statements
with IDs and gate names. Human-voice prose belongs in the repo's docs,
not in `AGENTS*.md` or `agents/`.

## build

Follow `reference/build.md`. It needs the framework in place; without
`AGENTS.project.md`, offer `setup` and stop. The user states the intent;
`scripts/scope.sh` picks the steps from the change and the run prints
each step as it starts. The run writes acceptance lines with IDs and
asks one round of questions only where an answer changes an acceptance
line or touches a contract. Then, when your tool list has `Workflow`
(Claude Code), start `workflows/build.js` from this skill's directory
with it: this section is the instruction to call that tool. With no
`Workflow` tool, do the same steps yourself in the order `build.md`
gives. Either way the change goes test first through the gates and a review
by an agent that did not write it to a queued merge or a `needs-human` label.
A small change skips the issue and the plan, gets one reviewer, and leaves
the range gates to CI when the base branch requires them; a docs-only change
skips the issue, the tests, and the review. It never edits a gate, a baseline,
or an instruction file to get green; it stops and reports instead.

## review

Follow `reference/review.md`. It needs the framework in place. Fetch the
PR into a worktree, read its acceptance lines, and settle whether its
code may run on this machine: a fork PR gets only the gates that read
the diff. Then, when your tool list has `Workflow`, start
`workflows/review.js` from this skill's directory with it (this section
is the instruction to call that tool); otherwise run the checks and
start the two reviewers yourself. Show the user the verdict, the route,
each gate, and the findings under Standards and Spec. Post a comment
only when asked. Never fix, push, approve, or merge.

## refine

Follow `reference/refine.md`. It audits rules without gates, contract
names that no longer exist, and the commit history since the last
refine, and it proposes edits through the self-improvement protocol as
one PR. It removes rules with no incident behind them as readily as it
adds gates.

## Common mistakes

| Mistake | Fix |
|---|---|
| A contract with a guessed symbol name | Every name in a `Path:` line is greppable in the tree; the instruction gate fails otherwise |
| Writing ten contracts on day one | Start with the places that have one sanctioned path and a violation today; add the rest through refine |
| A gate that passed on first run | Prove it red with a scratch violation first; a gate that never failed proves nothing |
| Vendoring slop-mop into the repo | It installs per agent from its repo, and only when the user says yes |
| Installing slop-mop without asking | It is a second skill from another repo, loaded by every later session; the user decides |
| Instruction prose polished for people | Agents read it. Statement, one-clause why, gate name |
| Skipping the model gate because the repo is small | Discovery quality is the deliverable; the gate is first for a reason |
| A setting edited into a `.sh` gate | It goes in `scripts/gap-trap.conf`; an edited script has to be merged on every update |
| A build run that edits a gate or baseline to get green | Stop and report; the tamper gate fails it anyway |
| Acceptance lines rewritten to match the code | A wrong line goes back to the user; the code moves, the line does not |

## update

`/gap-trap update` brings everything up to date: this skill, slop-mop when
it is installed, and the gates of the current repo. Typing it is the
approval for all three. Ask no questions. The user's one decision is
whether to merge the PR that step 3 opens.

1. Run `sh <this skill's directory>/update.sh` and show its lines. It
   installs the latest release (the `stable` branch), or leaves a newer
   copy from `main` alone. It updates the copy the way it was installed and saves a copy with local
   changes before it replaces it. It refuses a git checkout; there the
   user runs `git pull`.
2. Run `sh <this skill's directory>/status.sh`. If its `slop-mop:` line
   says an update is available, run `sh <that directory>/update.sh`,
   which keeps `personal.md`. When a line names local changes to
   slop-mop, copy those files to `~/.gap-trap-backup/` first and say
   where they are. Not installed: leave it so. Two separate copies: update
   the one in `~/.agents/skills` and report the other; delete nothing.
   A failure here does not stop step 3.
3. When `status.sh` prints no `this repo:` line, the repo is current; go
   to step 4. If an open PR from a `gap-trap/update-` branch exists, name
   it and go to step 4. Otherwise:
   a. `git fetch`, then make a worktree in your scratch directory on a new
      branch `gap-trap/update-<date>` off the remote's default branch. The
      user's checkout does not move.
   b. In it, run `sh <this skill's directory>/sync-gates.sh`. It copies
      the missing gates, moves the repo's settings into
      `scripts/gap-trap.conf`, replaces the copies that had no other edit,
      merges the rest, and adds the hooks. Resolve each conflict it names: take the
      template's new behavior and keep what the repo added on purpose.
   c. Set what the added gates need in `scripts/gap-trap.conf`, not in the
      scripts, from the commands, paths, and patterns the repo's own gates
      and CI already use. Set `GT_DOCS_GATES_CMD` there when it is unset,
      and add the file to the tamper paths in `CODEOWNERS`. When P1, P2, P3,
      or C7 in the repo's `AGENTS.md` says otherwise than the template's,
      take the template's wording. Add the CI
      steps and `CODEOWNERS` lines for them, as setup step 5 does. A gate
      that cannot work in this repo is left out of CI and the hooks, with
      the reason in the PR.
   d. Prove each added or merged gate red, run the repo's full gate
      command, and commit one gate per commit, as setup step 6 does.
   e. Push the branch and open the PR. Its body lists what was added,
      what was merged, each value you chose, and any gate left out. Never
      merge it.
   Without a remote, stop after the commits and name the branch.
4. Report in a few lines: the release installed, that it applies from the
   next session (a harness loads its skills when a session starts), what
   happened to slop-mop, and the PR link or "this repo is current".

## on / off

`/gap-trap on` makes this clone run plain requests through the pipeline:
a prompt that asks for a change runs as `build`, a prompt that asks for
a look at a PR runs as `review`, and a question gets an answer.
`/gap-trap off` ends that. The setting is per clone and is not
committed.

1. It needs the framework in place and `scripts/auto.sh`. Without
   `AGENTS.project.md`, offer `setup` and stop. Without the script, or
   without the `UserPromptSubmit` hook in `.claude/settings.json`, offer
   to run `update`, which adds both, and stop.
2. Run `sh scripts/auto.sh on` or `sh scripts/auto.sh off` and show its
   line. Bare `/gap-trap auto` runs `sh scripts/auto.sh status`.
3. In Claude Code the hook prints the instruction before each prompt
   from then on. A harness with no prompt hook relies on P11 in
   `AGENTS.md`, where the agent checks the status itself; tell the user
   that this is less reliable than the hook.

## status

`/gap-trap status` runs `sh <this skill's directory>/status.sh` in the
current repo and shows its lines as they are. `auto:` is on or off in
this clone. `this repo:` names gate scripts that are missing or older
than the skill's, and is absent when there are none. `refine: due` names
the scope where fixes piled up since the last refine; offer to run it, and
it is absent when nothing is due. `gap-trap:` and
`slop-mop:` say whether GitHub has something newer; only these two read
the network. `update available` means there is a newer release. Changes "not on
GitHub" are local edits or unpushed work; `/gap-trap update` saves them
before it replaces the copy. Two `slop-mop:` lines with different
directories mean two separate copies. It changes nothing.
