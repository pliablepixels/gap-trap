# Gates

Each gate below has a spec and reference implementations under
`templates/gates/`. Pick by stack:

| Stack | Instruction gate | Proven red | Ratchet |
|---|---|---|---|
| Node (vitest/jest) | `instruction-gate.test.ts` | `proven-red.mjs` | `ratchet.mjs` |
| Python (pytest) | `instruction_gate_test.py` | `proven-red.sh` with `python -m pytest "$@"` | `ratchet.sh` |
| Go, Rust, Java, Ruby, .NET, PHP, Swift, C++, anything else | `instruction-gate.sh` as a CI step and pre-commit hook, or a port into the runner | `proven-red.sh` with the runner in `run_tests` | `ratchet.sh` |

The stop, tamper, dependency, acceptance-trace, flake, and mutation
gates are shell on every stack. The `.sh` references need only git,
grep, awk, and the repo's test command, and were run against a Go repo and the origin TypeScript repo.
`github-ci.yml` is written for Node; on another stack replace the
setup-node and `npm` steps with the toolchain's (`actions/setup-go`,
`actions/setup-python`, `dtolnay/rust-toolchain`) and call the `.sh`
gates through the Makefile.
A native port into the runner is better when one is cheap (the gate then
runs with `npm test` or `pytest` and nobody forgets it); the shell gate
is the fallback that always works. Keep the same assertions and failure
messages whichever you pick. Every gate is proven red with a scratch
violation before it lands.

Unit test file patterns by stack, for the proven-red classifier and the
test-dir exemptions:

| Stack | Unit test files | Runs a subset by |
|---|---|---|
| Node | `*.test.ts`, `*.spec.ts`, `__tests__/` | file paths |
| Python | `test_*.py`, `*_test.py`, `tests/` | file paths |
| Go | `*_test.go` beside the source | package dirs (`go test ./pkg`) |
| Rust | `#[cfg(test)]` in source, `tests/*.rs` | `cargo test <name>`; whole crate is fine |
| Java/Kotlin | `*Test.java` under `src/test` | `-Dtest=Class` (Maven), `--tests` (Gradle) |
| Ruby | `*_spec.rb`, `spec/` | file paths |
| .NET | `*Tests.cs` | `--filter` |

## Instruction gate

Spec (one test file, runs with the unit tests). In `Path:` and `Gate:`
lines, backtick only what the gate can look up: a file path (contains
`/`) or a bare symbol. A symbol on a `Path:` line is looked for inside
the paths that line names, because that is the claim the line makes; a
symbol anywhere else is looked for across the non-test source. A
counter name, a dotted call such as `log.Print`, or a flag goes
unquoted. Lines may wrap: a field runs on until the next field or a
blank line. The minimum contract count is the honest number, two is
fine; never pad. Cite commit hashes with at least 7 characters (`git
log --oneline` prints 7) and the gate resolves them.

1. `AGENTS.project.md` has at least N contracts and each has `Owns:`,
   `Path:`, `Never:`, `Gate:` lines.
2. Every backticked token in a `Path:` or `Gate:` line exists: a token
   with `/` is a file path; any other is a symbol, resolved against the
   paths its own `Path:` line names and otherwise against the non-test
   source. A symbol that survives only in a test is not a symbol the
   code uses. Failure names the contract and the token. A contract
   whose `Path:` and `Gate:` lines give the gate nothing to look up
   fails too.
3. `AGENTS.md` contains none of a list of project-specific tokens
   (product name, framework names, file paths). Fill the list from
   discovery.
4. `AGENTS.md` + `AGENTS.project.md` + `CLAUDE.md` all exist and stay
   under a word budget. Set it at current count plus room; raising it
   needs a reason in the commit message. Summing only the files that
   happen to be present means deleting one comes in under budget.
5. Every commit hash (7 to 40 hex characters) cited in `domain-context.md` exists
   (`git cat-file -e <hash>^{commit}`; CI needs full history).
6. Knowledge files (`domain-context.md`, `glossary.md`,
   `out-of-scope.md`, `agent-workflows.md`) contain no email or IP
   address.
7. Every `rule <ID>` cited in the developer docs exists in `AGENTS.md`.
8. Grep gates for each contract Never clause a text search settles,
   comments stripped by a scanner that knows a string from a comment,
   with the sanctioned file(s) exempt. The
   instruction gate holds only the clauses that are clean today (zero
   is the number). A clause with violations today goes into the ratchet
   as a count instead, so the backlog can fall but not grow and the
   instruction gate never carries an allowed number.

9. Every check states its own denominator: tokens resolved, files
   scanned, contracts read. A check that quietly measured nothing
   reports the same green as one that measured everything, which is how
   a gate dies without anyone noticing (M2).

References: `templates/gates/instruction-gate.test.ts` (vitest),
`templates/gates/instruction_gate_test.py` (pytest),
`templates/gates/instruction-gate.sh` (any stack; config through `GT_*`
environment variables or the block at the top). The vitest port imports
`node:*` and uses `__dirname`; a repo whose type check covers the test
directory needs `@types/node` installed or the gate itself fails `tsc`.

## Proven red

Spec: for a PR range, take the unit test files changed since the fork
point, copy them into a worktree at the fork point, run each one there,
and fail when it passes. Judge each file on its own result: batched into
one run and one exit status, a file that passed on the old code rides
out on a failing sibling. The same holds for tests inside one file where
the runner reports each test: a test whose name the fork-point copy of
the file lacks is new, and a new test that passes on the old code fails
the gate even when another test in its file went red. The Node port gets
the old names by running the fork-point copy first. The shell port only
sees a file's exit status, so there a new test can still ride out on a
failing test in the same file. A test deleted at head is not run, because
the worktree still holds its older copy, which passes.

Skip and say why when no source changed, when the only source changes
are the gate scripts (proven red by scratch violation), when the title
type is `docs|chore|ci|refactor|build|style|test` and no unit test
changed, or when the only changed tests are end-to-end and need a live
server. A push has no title, so there every commit that touches source
needs a skip type in its own subject; otherwise the gate fails and lists
the commits without one. The last two are bypasses rather than proofs — a title is
unverified text — so they are announced as CI warnings. A test-support
file is not a test and excuses nothing. Fail when source changed and no
test did.

Read the runner's report: count assertion failures and missing
references (`is not a function`, `Cannot find module`, `undefined:`)
apart per file, print both, and warn for each file whose red is only a
missing reference. Match assertion evidence against the runner's own
verdict lines, not the whole output: pytest echoes the failing source
line, so a bare `assert` over everything marks every missing-symbol red
as an assertion red. A non-zero exit with no report, no sign the runner
started, or a status of 126, 127 or a signal is a gate that could not
run: exit 2, never a pass.

References: `templates/gates/proven-red.mjs` (Node, reads the vitest
JSON report) and `templates/gates/proven-red.sh` (any stack, reads the
runner's text output with a cross-language missing-symbol pattern).
Adapt the three classifiers (unit test, test support, non-code) and the
`run_tests` command. CI job: `templates/gates/github-ci.yml`.

## Ratchet

Spec: a JSON baseline of named counts. The check fails when a count
grows, prints improvements when one falls, and fails when the baseline
sits more than a small slack above the real count (a raised number
nobody lowered back). Every baseline name is checked, not only the
configured counters, so deleting a counter cannot retire the number it
held. A counter command that fails, or prints anything but one whole
number, is an error and exits 2: counted as zero it reads as a cleared
backlog.

`--update` only lowers. A count that rose, or a baseline name whose
counter has gone, needs a hand edit, so the raise arrives as a
reviewable diff with a reason in the commit message rather than as a
flag the agent can reach for.

The ratchet is always installed, because C2, C6, and C7 in `AGENTS.md`
name it as their gate. Seed it with what the repo supports: files over
the C2 length limit (always), lint problems per rule when a linter runs
(from its JSON output; ESLint's `max-lines` rule then covers C2 with no
new code), each contract Never clause that has violations today, test
files that mock the repo's own modules, assertions that only prove
existence, fixed sleeps in end-to-end steps.

References: `templates/gates/ratchet.mjs` (Node) and
`templates/gates/ratchet.sh` (any stack: counters are shell one-liners in
`.ratchet-counters`, the baseline is a text file).

## PR body check

Spec: a CI job on same-repo, non-bot PRs. A docs-only PR (`scope.sh`
tier `docs`) skips it, since P1 asks no issue of one. Fails when `## Acceptance`
has no content after stripping HTML comments. On a `feat` title, fails
when `## Spec` has no content. The template is
`templates/pull_request_template.md`. The check lives in a script the
job calls, so it can be proven red locally with a body on stdin. The
title and body reach the script through environment variables, never
interpolated into the `run:` text (a PR title is attacker-controlled).

Reference: `templates/gates/pr-body-check.sh`, called by the
`pr-acceptance` job in `templates/gates/github-ci.yml`.
On GitLab the same shell reads `CI_MERGE_REQUEST_DESCRIPTION` and
`CI_MERGE_REQUEST_TITLE` in a `rules: - if: $CI_MERGE_REQUEST_IID` job.
The three CI jobs (gates, proven red, PR body) map one to one onto any
provider; only the checkout depth (full history for the hash check) and
the toolchain setup step change.

## Mutation smoke

Spec: a list of `{file, from, to, tests}`; for each, replace `from` with
`to`, run `tests`, require failure, restore the file whether or not the
run failed. A `from` that no longer occurs in its file is a stale target
and exits 2. Start with three or four risky modules (auth, the API
client, a parser). Runs in CI, about two seconds per target.

Reference: `templates/gates/mutation-smoke.sh`, targets one per line in
`.mutation-targets` as `file|from|to|test command`.

The smoke checks chosen spots. For a full pass over what a PR changed,
point the stack's mutation tool at the changed files and hold the
survivor count in the ratchet: StrykerJS with `--mutate` set to the
changed files, mutmut or cosmic-ray on the changed Python modules,
`cargo mutants --in-diff`, go-mutesting or gremlins on the changed
packages. It costs minutes per PR, so it goes in CI only, and only once
the smoke has run clean for a while.

## Stop gate

Spec: a Claude Code `Stop` and `SubagentStop` hook (subagents fire only
the second). When an agent ends its turn with changes (versus HEAD,
untracked, or commits ahead of upstream, or of the default branch when
there is no upstream yet), run the
gates covering those paths: related tests, the instruction gate, the
ratchet. Red, or could not run: exit 2 with the tail of the output on
stderr, which the harness hands back to the agent as the reason to
continue. After `GT_STOP_MAX` (default 3) blocks in a row it lets the
turn end and says the gates are still red, so a gate nobody can fix
does not loop; a green run resets the count. `claude -p` runs it too
unless started with `--bare`.

Keep the covering set under about a minute: tests related to the
changed files (`vitest related --run`, `pytest --testmon`, the changed
Go packages), then `gates:fast`, not the full suite. Related tests follow
imports, so a gate that scans the tree (the instruction gate, the
ratchet) never counts as related to anything and has to run every time.
The full suite and build run once before push (P3) and in CI.

A green run writes a stamp to the git dir: the fork point, the content of
every file changed since, and the gate commands. A run on the same content
passes without running anything, also after a commit. P3 has the agent verify with the
same script, so the hook at the end of its turn is free, and a turn that
changed nothing since does not pay for the gates again. In an eval on a
1,400-file repo, agents without this ran the full gates and a production
build by hand on a one-line change, and then the hook ran the suite again.

Set `GT_DOCS_GATES_CMD` to the instruction gate alone. A change that
touches only documentation and instruction files runs that and nothing
else. On that same repo the full covering set took 26 to 36 seconds.

The first block of a red streak adds a `mode=stop` line to the run ledger
with the first failing line of the output, so refine also sees the sessions
that never ran `build`.

Reference: `templates/gates/stop-gate.sh`, wired by
`templates/claude-settings.json` into `.claude/settings.json`. Codex has
the same `Stop` event (exit 2 blocks, stderr becomes the continuation
prompt) in `.codex/hooks.json` or a `[hooks]` table in `config.toml`;
repo hooks run only after the user trusts the project's `.codex/` layer
and the hook (`/hooks`), so say so in the report.

## Tamper gate

Spec: for a range, fail when it changes a protected path (gate scripts,
baselines, CI workflows, the instruction files, the harness settings,
`CODEOWNERS`), deletes or renames away a test file, adds a skip or focus
marker in a test, or removes more assertion lines than it adds in a test
file that still exists. With `GT_GATE_CHANGE_APPROVED=1` each finding is
a warning and it exits 0. A baseline whose counts only fall is no finding,
because that makes the ratchet stricter. CI sets that only from a
`gate-change-approved` label; the protection is `CODEOWNERS` on the same
paths with code-owner review required in branch protection, so an agent
cannot approve its own gate change. The CI job honours the label only
when the last person to apply it is in the `GT_APPROVERS` repo variable,
because any token with triage access, an agent's included, can add a
label. Protected paths also cover the runner, lint, and type-check
configs and `package.json`: emptying a lint config or pointing the runner
at no tests turns every gate green without touching a gate file. Added
assertions that prove only existence or truthiness (`toBeDefined()`,
`assertIsNotNone`, a bare `assert x`) are findings too, since swapping
`toBe(5)` for `toBeDefined()` keeps the assertion count. A weak assertion
fails the gate, and the author rewrites it; `scope.sh` does not count it as
high risk, so it needs no person. Setup writes the
`CODEOWNERS` lines and `GT_APPROVERS` with the maintainer's login.

Reference: `templates/gates/tamper-gate.sh`.

## Dependency gate

Spec: for a range, when a dependency manifest gains a line, require a
`## Dependencies` section with content in the PR body, or a
`Dependency:` trailer on a commit in the range. Lockfile-only changes
pass. The gate for C1.

Reference: `templates/gates/dependency-gate.sh`.

## Acceptance trace

Spec: every list line under `## Acceptance` in the PR body carries an
ID (`[A1]`), IDs are unique, and each ID appears in a unit or end-to-end
test file the range adds or changes. A line with `no-test: <reason>`
passes with a warning, for behavior an existing gate already covers
(P2). The gate for P1's acceptance lines.

Reference: `templates/gates/acceptance-trace.sh`.

## Flake check

Spec: run each unit test file the range adds or changes `GT_FLAKE_RUNS`
times (default 5) at head, in shuffled order where the runner can, and
fail on any red run. Proven red judges a test once on the old code; this
judges it several times on the new code.

Reference: `templates/gates/flake-check.sh`.

## Docs gate

Spec: for a range that holds a `feat` or `fix` (a commit subject, or the
PR title) and changes code, require a changed documentation file, or a
`## Docs` section with content in the PR body, or a `Docs:` trailer on a
commit in the range. Test files and docs are not code, so a test-only or
docs-only range passes. The gate for P10. It cannot judge whether the
right doc changed; the Standards review does that.

Reference: `templates/gates/docs-gate.sh`, called by the `docs` job in
`templates/gates/github-ci.yml`.

## Scope

Spec: a router, not a gate; it fails no change. For a range it prints a
tier, a risk, and one line per build step: `run`, or `skip` with the
reason. Tiers: `docs` when only documentation changed; `full` when the
tamper gate has findings other than a weak assertion, a dependency manifest or a human-only path
changed, or the code files or code lines pass `GT_SMALL_FILES` (5) or
`GT_SMALL_LINES` (150), tests and docs not counted; `small` otherwise.
Playbooks under `agents/` never count as docs. Risk is `high` for the
first three causes only, so size changes the route and not who merges.
`--tier <name>` prints a tier's route with no range, for the start of a
build run. In CI it writes `tier` and `risk` as step outputs and the
route to the job summary. Build mode, the `pr-acceptance` job, and the
agent loop all read it, so the steps a change gets are defined once.
Set the two limits from the repo's own history: the size under which
its past changes needed no second look.

Reference: `templates/gates/scope.sh`. The tamper gate protects it.

## Run ledger

Spec: not a gate. `add field=value ...` appends one tab-separated line
per build or review run, and per red streak of the stop gate, to `gap-trap-runs.tsv` in the git directory:
time, head, mode, issue or PR, tier, risk, status, the step a stopped
run stopped at, the gates that went red, the two review finding counts,
and the must-fix findings. `summary [--since <date>]` counts runs by
mode, status, and tier, stops by step, reds by gate, and lists the
findings. The file is shared by the clone's worktrees and never
committed, so it adds no diff and records stopped runs too. `GT_LEDGER`
moves it to a shared path. Refine reads it (refine.md, the run ledger
step).

Reference: `templates/gates/run-ledger.sh`.

## Auto mode

Spec: not a gate. `on` writes the empty file `gap-trap-auto` in the git
directory, `off` removes it, and `status` prints which. `hook` prints
nothing when the flag is absent. When it is present, `hook` prints one
instruction: a prompt that asks for a change runs as `build`, a prompt
that asks for a look at a PR runs as `review`, and a question gets an
answer. A Claude Code `UserPromptSubmit` hook runs `hook` before each
prompt the user types, and its output goes to the agent with the prompt.
The hook does not run for the task a run hands to a subagent, so a
build does not start a second build. The flag is per clone, shared by
its worktrees, and never committed. `hook` always exits 0, because a
non-zero exit there would block the prompt.

The model still decides whether a prompt asks for a change or asks a
question. The instruction tells it to ask once when it cannot tell and
to say in one line which it picked. A harness with no prompt hook has
only P11 in `AGENTS.md`, where the agent runs `status` itself.

Reference: `templates/gates/auto.sh`, wired by
`templates/claude-settings.json`. The tamper gate protects it.

## Agent loop

Optional. Build mode already reviews each change and queues its merge
from the author's machine; install the loop when that machine should not
hold the only lock.

Spec: three CI jobs for PRs that agents open. Review runs the Standards
and Spec reviews in two fresh contexts and fails on a FAIL verdict, so
it can be required; a failed review labels the PR `needs-human`, and a
`docs` tier PR skips the review. Fix answers a red CI run on the PR's branch, at most
three times (counted by `Autofix-Attempt:` trailers), under the same
limits as a person: no gate, baseline, or test edits. Merge queues
`gh pr merge --auto` when `scope.sh` prints `risk low` (tamper gate
clean, no dependency manifest changed, no path in `GT_HUMAN_PATHS`) and
labels a `risk high` PR `needs-human`. The merge job checks `allow_auto_merge`
first, because `--auto` with it off merges at once.

Reference: `templates/gates/agent-loop.yml` (GitHub Actions,
`anthropics/claude-code-action@v1`). It needs `ANTHROPIC_API_KEY` and a
push token (`GT_PUSH_TOKEN`): a push made with `GITHUB_TOKEN` starts no
CI run, so the fix would never be checked. The fix job's `workflow_run`
trigger is not covered by the action's docs; prove it once on a
throwaway PR with a deliberate red before relying on it (M2).

## Architecture gates

A grep gate settles a Never clause that names a token. It misses a layer
crossing (the UI importing the database module) and an aliased bypass
(`const f = fetch`). Where a contract's Never clause is about who may
import whom, gate it with the stack's import-graph tool instead of
`Gate: review`: dependency-cruiser (JS/TS), import-linter (Python),
ArchUnit (Java/Kotlin), depguard in golangci-lint (Go), cargo-deny bans
or crate visibility (Rust). Clean today: a blocking rule. Violations
today: the tool's violation count goes into the ratchet.

## Security scanning

On GitHub, setup turns on secret scanning with push protection and
CodeQL default setup (`gh api -X PATCH repos/{owner}/{repo}` with
`security_and_analysis`, and `repos/{owner}/{repo}/code-scanning/default-setup`)
when the user's plan allows it, and says when it does not. Both run
without a workflow file. Elsewhere, add a gitleaks job and a semgrep job
whose finding count goes into the ratchet. Known-vulnerable dependencies
go into the ratchet as a count from `osv-scanner` (any stack) or the
package manager's audit (`npm audit --json`, `pip-audit -f json`,
`govulncheck -json`), so a PR cannot add one.

## Combined gate command and hooks

Add one command that runs the unit tests, the build or type check, the
blocking lints, the instruction gate, and the ratchet, so P3 has a name
to cite: `npm run gates` on Node, a `gates` target in a `Makefile`
everywhere else (Python, Go, Rust, Java all read a Makefile). Add a
second, `gates:fast` (or `make gates-fast`), with only the instruction
gate, the ratchet, and the type check; the stop gate runs it after the
related tests. Cost it:
the origin repo's runs in about a minute locally.

Pre-commit: Node repos use husky; every other stack gets a versioned
`.githooks/pre-commit` that runs the instruction gate and the ratchet,
enabled once per clone with `git config core.hooksPath .githooks`. Lint in
the hook through the ratchet, never as the raw linter on staged files: the
raw linter reports the backlog of every file the commit touches, so a hook
that only warns prints red on commits that are fine, and agents learn to
read red as noise. The
project rules name that command so an agent runs it on a fresh clone.
CI re-runs the same gates, so a skipped hook changes nothing that
merges.

No CI provider yet: write the GitHub Actions workflow when the remote is
GitHub or there is no remote (it is the reference and costs nothing
unused), and say in the report that no CI runs until the repo is
pushed there. A GitLab remote gets the three jobs as `.gitlab-ci.yml`.

## What not to add

- Coverage thresholds gate nothing on a PR run. A ratchet on what tests
  catch beats a percentage.
- A second run of the same linter (an advisory pass beside a ratchet).
- Any gate whose input you have not read once. A gate that scans
  nothing is green (M2); assert the file count it scanned.
- A pass-branch for a known red. A gate that reads the failure text and
  succeeds on a match (`if output includes "Environment variable not
  found: DATABASE_URL" then pass`) exempts every future failure that
  prints the same string, including the one it was built to catch. A
  red that stays for now is a ratchet count or an out-of-scope entry,
  recorded outside the gate, and the gate keeps failing on it.
