# Build

Takes a user's intent to a merged PR. The user says what they want; every
step after that is checked by a gate or by a review in a separate context,
and the run stops and reports instead of guessing when neither can settle
a question. The run does only the steps the change needs, and says which.

`/gap-trap build "<what the user wants>"`

## Route

`scripts/scope.sh` owns the list of steps and which tier skips which. The
headings below are its step names. Keep no second list in a prompt or a
brief; print the script's output.

1. After reading the intent and the code it touches, name a provisional
   tier and print `sh scripts/scope.sh --tier <tier>`:
   - `docs`: only documentation changes.
   - `small`: one logical change you expect to stay inside the script's
     size limits, with no contract change, new dependency, destructive
     operation, or human-only path. It opens no issue and starts three
     agents: one does the work, one reviews, one opens the PR.
   - `full`: anything else. Between two tiers, take the higher.
2. Before a step starts, print `build: <step>`. A skipped step is not
   announced again; the route already gave its reason.
3. Before the `pr` step, run `sh scripts/scope.sh <fork-point> HEAD`. The
   tier it prints is the one that counts. When it is higher than the
   provisional tier, run the steps the new route adds, in route order,
   before the PR. Never argue a tier down. A change too large for `small`
   is split into two runs or takes the full route.
4. The final route goes in the PR body under `## Route` and in the report.

## Runner

The steps after `acceptance` run one of two ways. The route and the gates
are the same in both.

- The harness has a `Workflow` tool (Claude Code): call it with
  `scriptPath` set to `workflows/build.js` in this skill's directory and
  `args` of `{intent, tier, acceptance, issue, base, ci}`. `ci` is true only
  when the base branch requires the gate jobs (the unit tests, proven red,
  tamper): `gh api repos/{owner}/{repo}/branches/<base>/protection/required_status_checks --jq .contexts`.
  When that call fails or a job is missing, pass false and the run checks the
  range here. The script starts
  every agent and writes every brief, so the agent that writes the code
  cannot skip the review or brief its own reviewer. The script cannot ask
  the user anything, so finish `acceptance` first. `/workflows` shows each
  phase as it runs. When the script returns, report its `steps` list.
- No `Workflow` tool (Codex, any other harness): do the steps below
  yourself, in route order. In `review`, start the two reviewers as
  subagents and give each only the review text from that section, the diff
  range, and the acceptance lines.

## Preconditions

Stop and say which one failed:

- The repo has the framework (`AGENTS.project.md`, the gates it names, the
  stop gate in `.claude/settings.json`). Without it, offer `setup`.
- The default branch is green. On GitHub read its last CI run
  (`gh run list --branch <base> --limit 1`); only without CI run the
  combined gate command on a clean checkout. A red base makes every later
  red ambiguous.
- `gh auth status` passes when the remote is GitHub. No remote: the run
  ends at a local branch and a PR body file, and says so.

## acceptance

Read `AGENTS.project.md`, `agents/project/out-of-scope.md`,
`agents/project/glossary.md`, and the code the intent touches. Write the
acceptance lines:

- One observable outcome per line, as a person sees it: data, a response,
  a file, an error message. Given/When/Then when it has a precondition.
- An ID per line, `[A1]`, `[A2]`. The acceptance-trace gate holds each ID
  to a test.
- Each line a test can check. A line no test can check gets rewritten
  until one can, or becomes a question.
- Edge cases the intent implies (empty input, a duplicate, a failure of
  the system boundary) get their own lines. Invariants I1 and I2 apply
  whether the user said so or not.

Ask the user one round of questions, only where the answer changes an
acceptance line or touches a contract: two readings of the intent that
lead to different behavior, a conflict with `out-of-scope.md` or a
contract, a destructive operation, a new dependency, a UX choice P7 says
needs approval. Each question offers the options and the default you will
take. Everything else takes the default and lists it in the issue under
`Assumptions`. No questions needed: say so and go on.

In the `full` tier, open the issue (P1) with the acceptance lines and
assumptions. When the intent names an existing issue, use it in any tier
and add them as a comment. No GitHub: write it to `<scratch>/issue.md`. In
the `small` tier the PR body carries the lines, and one or two lines are
usually enough.

## branch

Make a worktree on a branch named `gt/<issue number>-<slug>`, or
`gt/<slug>` when there is no issue. The agent loop's fix
job acts only on `gt/` branches, so it never pushes to a person's branch.

## plan

`full` only. Split the work into tasks when it spans contracts or more
than a few files; each task names the acceptance IDs it carries. One
agent per task, in order, each with a fresh context. Long runs keep the
ledger the workflow playbook describes. The other tiers are one task, so
one context reads the code once and makes the whole change.

## tests-first

One test or more per acceptance ID, the ID in the test name
(`it('[A1] rejects an empty title', ...)`), at the tier
`agents/project/testing.md` routes it to. Run only those tests on the
unchanged code and read the red: an assertion failure, not only a missing
symbol (P2). A test that passes here tests the wrong thing; rewrite it.
Commit a test together with the code that turns it green. A commit of a red
test alone cannot pass the stop gate, and proven red does not need one: it
runs the new tests against the fork point.

## implement

Contracts are the only path; a change that needs a bypass stops and asks,
it does not bypass. Before editing, count the code lines of each file the
change adds to. A file within 40 lines of the C2 limit gets the new code in
a new module from the start: the ratchet fails a file that crosses the
limit only at the gates, after the code is written, and the move then
costs a second pass. The stop gate blocks any agent from ending its turn
over a red gate (`Stop` for the main agent, `SubagentStop` for
subagents), so a report of "done" means its gates ran green, or that it
was blocked three times and says so.

## docs

Update the docs the change makes wrong or incomplete, per
`agents/project/documentation.md` (P10). When none change, say why in a
`Docs: none, <why>` line in the commit message. The docs gate fails a
`feat` or `fix` that changes code with neither.

## gates

`sh scripts/stop-gate.sh` before each commit. In the `full` tier also the
combined gate command once, before the PR, as a bare command (P6). In the
`docs` tier the stop gate is the whole step, and in the `small` tier too
when the base branch requires the gate jobs, because CI runs the full set.

## pr-gates

`full`, and `small` when the base branch does not require the gate jobs.
Over `<fork-point> HEAD`, bare commands, with the draft PR body in
`PR_BODY` where a gate reads it:

- `proven-red`;
- `flake-check`;
- `tamper-gate`, which must be clean: a build run never edits gates,
  baselines, instruction files, or deletes tests. A run that needs one of
  those stops and reports why;
- `dependency-gate`, `acceptance-trace`, and `docs-gate`;
- the mutation smoke when a target's module changed.

## review

`small`: one reviewer in a fresh context. It runs `scope.sh` first and
reports the tier and risk, so the author does not grade its own change; a
change it finds to be `full` takes the full review. Then it answers both
questions below. One fix, one scoped re-review, which runs `scope.sh` again.

`full`: two reviews in two fresh contexts, never the implementing agent:
Standards (the diff against contracts and playbooks,
skipping what a gate enforces) and Spec (the diff against each acceptance
line: missing, unrequested, or looks implemented but wrong). Each
reviewer changes no file and reports only what it verified in the code.
One fix wave with the whole findings list, the `pr-gates` again, then one
scoped re-review of the fix. A Spec finding that the acceptance line
itself was wrong goes back to the user; never edit an acceptance line to
match the code.

## pr

Push and open the PR from `templates/pull_request_template.md`: the
acceptance lines quoted with their IDs, and the output of
`sh scripts/scope.sh <fork-point> HEAD` under `## Route`. CI runs the
gates on it (`templates/gates/github-ci.yml`, which needs no secret).

After a `small` run left the range gates to CI, start
`gh pr checks <pr> --watch --fail-fast` in the background and report the
PR without waiting. When a check goes red, read its log, fix the cause on
the same branch, and push once. Red again: label the PR `needs-human`, stop,
and report. Put each red check in the run's ledger line.

## merge

By the risk line of `scope.sh`:

| Risk | When | Merge |
|---|---|---|
| Low | review passed or a `docs` tier PR, tamper gate clean, no dependency manifest changed, no human-only path | `gh pr merge --auto --squash`, after confirming `allow_auto_merge` is true |
| High | anything else | label `needs-human`, stop |

P8 allows the low-risk merge and nothing else. Auto-merge waits for the
required checks, so a red CI gate still blocks it. Size sets the tier,
not the risk: a large change takes the full route and can still merge
itself.

The agent loop (`templates/gates/agent-loop.yml`) is optional. It repeats
the review inside CI, answers a red CI run up to three times, and makes
the merge decision there. Install it where the author's machine should
not hold the only lock. It needs an API key and a push token as secrets.

## Stop conditions

Stop, report, and leave the branch as it is when: a question in
`acceptance` has no safe default; the gates stay red after one fix; the
review fails twice; a gate could not run (exit 2); or
the only way forward weakens a gate. Never lower a bar to finish. The
report gives the issue, the PR, the final route with each step marked run
or skipped, each acceptance ID with its test, the gates run with their
counts, the review verdicts, and the risk. When an issue or PR exists,
post the report there as a comment too: the user may not be at the
terminal.

## ledger

Every run, finished or stopped, ends by recording itself:

```
sh scripts/run-ledger.sh add mode=build ref='#<issue or PR>' tier=<tier> risk=<risk> \
  status=<done|stopped> step=<where it stopped> red=<gate,gate> \
  standards=<count> spec=<count> finding='<axis>: <where>: <problem>'
```

`red` names every gate that went red at any point, fixed later or not,
and each `finding` is one must-fix review finding. From the workflow,
these are the `red` and `review` fields of its result. A finding fixed
before merge leaves no commit, so this line is the only record `refine`
has of what the gates and reviews caught.
