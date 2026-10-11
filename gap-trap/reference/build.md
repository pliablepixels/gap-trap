# Build

Takes a user's intent to a merged PR. The user says what they want; every
step after that is checked by a gate or by a review in a separate context,
and the run stops and reports instead of guessing when neither can settle
a question.

`/gap-trap build "<what the user wants>"`

## 0. Preconditions

Stop and say which one failed:

- The repo has the framework (`AGENTS.project.md`, the gates it names, the
  stop gate in `.claude/settings.json`). Without it, offer `setup`.
- The default branch is green: run the combined gate command on a clean
  checkout of it. A red base makes every later red ambiguous.
- `gh auth status` passes when the remote is GitHub. No remote: the run
  ends at a local branch and a PR body file, and says so.

## 1. Intent to acceptance lines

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

Open the issue (P1) with the acceptance lines and assumptions. No GitHub:
write it to `<scratch>/issue.md`.

## 2. Branch and plan

Make a worktree on a branch named `gt/<issue number>-<slug>`; the
agent loop's fix job acts only on `gt/` branches, so it never pushes to a
person's branch. Split the work into
tasks only when it spans contracts or more than a few files; each task
names the acceptance IDs it carries. Long runs keep the ledger the
workflow playbook describes.

## 3. Tests first

One test or more per acceptance ID, the ID in the test name
(`it('[A1] rejects an empty title', ...)`), at the tier
`agents/project/testing.md` routes it to. Run them on the unchanged code
and read the red: an assertion failure, not only a missing symbol (P2).
A test that passes here tests the wrong thing; rewrite it. Commit the
tests as `test:` before any implementation, so proven red has a fork
point to judge them against.

## 4. Implement

Dispatch per the workflow playbook. The stop gate blocks any agent from
ending its turn over a red gate (`Stop` for the main agent,
`SubagentStop` for subagents), so a report of "done" means its gates ran
green, or that it was blocked three times and says so. Contracts are the only path; a change that needs a
bypass stops and asks, it does not bypass.

## 5. Local gates

Before the PR, all of these, bare commands (P6):

- the combined gate command;
- `proven-red <fork-point> HEAD`;
- `flake-check <fork-point> HEAD`;
- `tamper-gate <fork-point> HEAD`, which must be clean: a build run never
  edits gates, baselines, instruction files, or deletes tests. A run that
  needs one of those stops and reports why;
- `dependency-gate` and `acceptance-trace` with the draft PR body in
  `PR_BODY`;
- the mutation smoke when a target's module changed.

## 6. Review

Two reviews in two fresh contexts, never the implementing agent:
Standards (the diff against contracts and playbooks, skipping what a gate
enforces) and Spec (the diff against each acceptance line: missing,
unrequested, or looks implemented but wrong). One fix wave with the whole
findings list, then one scoped re-review. A Spec finding that the
acceptance line itself was wrong goes back to the user; never edit an
acceptance line to match the code.

## 7. PR and merge

Push and open the PR from `templates/pull_request_template.md`, the
acceptance lines quoted with their IDs. CI then runs the gates and the
agent loop (`templates/gates/agent-loop.yml`): the review job repeats
both axes, the fix job answers a red run up to three times, and the merge
job queues auto-merge when the change is low risk:

| Risk | When | Merge |
|---|---|---|
| Low | review PASS, tamper gate clean, no new dependency, no path in `GT_HUMAN_PATHS` | `gh pr merge --auto` |
| High | anything else | label `needs-human`, stop |

P8 allows the low-risk merge and nothing else.

## 8. Stop conditions

Stop, report, and leave the branch as it is when: a question in step 1
has no safe default; the fix job used its three tries; the review fails
twice on the same finding; a gate could not run (exit 2); or the only way
forward weakens a gate. Never lower a bar to finish. The report gives the
issue, the PR, each acceptance ID with its test, the gates run with their
counts, the review verdicts, and the risk tier.
