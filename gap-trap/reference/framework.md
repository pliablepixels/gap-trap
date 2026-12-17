# The framework

What gap-trap installs, in agent terms. The origin is zmNinjaNg
(`docs/developer-guide/14-agent-development-model.rst` there), where one
maintainer landed 2,313 commits in eight months (fourteen reverts) with
agents writing the code and no one reading diffs. This file is the model; the templates
are its files.

## Four kinds of instruction

| Kind | Where | Form | Wins on conflict |
|---|---|---|---|
| Rule | `AGENTS.md` | ID, statement, one-clause why, gate | rule |
| Contract | `AGENTS.project.md` | Owns, Path, Never, Gate for one subsystem | rule |
| Practice | `agents/**` playbooks | advice with evidence (commit hashes), no ID | loses to rules |
| Fact | `agents/project/domain-context.md` | API quirk, platform behavior, failed approach, with hashes | loses to rules |

Rule IDs carry a tier letter: I invariants (never traded away), P process,
C code, M meta (govern the instruction files). Docs cite IDs, never
copied text, so a rule changes in one place.

## Contracts

A contract is four lines for one subsystem with one sanctioned path:

```
### HTTP
Owns: all network requests, including TLS handling.
Path: helpers in `src/lib/http.ts`.
Never: raw `fetch` or `axios`.
Gate: `tests/instruction-gate.test.ts` (no raw `fetch`/`axios`).
```

An agent reads it and learns, without opening source, who owns the
concern, the one way to use it, that a working bypass is still a bug,
and what will fail if it bypasses. `Gate: review` is allowed only when
no text search settles the Never clause.

## Gates

A gate fails a commit, a push, or a CI run. Kinds, cheapest first:

- **Grep gate**: a test that scans source for a forbidden pattern
  (`console.`, raw `fetch`, a static plugin import). Milliseconds.
- **Instruction gate**: a test over the instruction files themselves.
  Contract names exist in the tree, `AGENTS.md` has no project names,
  the always-loaded files stay under a word budget, cited commit hashes
  exist, no emails or IPs in knowledge files.
- **Ratchet**: a stored count that may fall or hold, never grow. For
  lint backlogs, mocks of internal modules, existence-only assertions,
  files over a length. Raising a number by hand needs a reason in the
  commit message.
- **Proven red**: CI runs the tests a range changed against the code
  from before the range, in a worktree at the fork point, and fails when
  they pass there. It says whether the red was an assertion failure or
  only a missing symbol.
- **Mutation smoke**: flip one branch in each of a few risky modules
  and require the module's tests to fail. The one check that proves
  existing tests can fail.
- **PR body check**: the body has acceptance lines (a reviewer compares
  them with the issue's); a `feat` PR names its spec or says why it has none.
- **Acceptance trace**: each acceptance line's ID appears in a test the
  PR adds or changes.
- **Tamper gate**: no edits to gates, baselines, or instruction files,
  no deleted or skipped tests, no dropped assertions, without code-owner
  approval. It keeps the other gates from being argued away.
- **Dependency gate**: a manifest change needs a stated reason (C1).
- **Docs gate**: a `feat` or `fix` that changes code changes a doc, or
  states why none changes (P10).
- **Flake check**: each changed test runs five times green at head.
- **Stop gate**: a harness hook that blocks the agent from ending its
  turn while the covering gates are red. The only gate inside the loop
  rather than after it.

Rule M2: read what a gate measured, not only its exit code. A job that
skips itself is green.

## Process rules that matter most

- P1 issue before work; PR quotes acceptance lines.
- P2 failing test before implementation; proven red enforces it.
- P3 run the gates covering a change before commit, all before push.
- P6 gates run as bare commands; output wrappers and compressors hid
  failures.
- P10 docs move with behavior.
- M1 a checkable rule needs a gate in the same change.
- M3 instruction files change only through the self-improvement
  protocol.
- M5 durable facts go to the domain playbook, not agent memory.

## Self-improvement protocol

Trigger: a breakage, a review finding, or a wasted session that a rule,
contract, or fact would have prevented. Action: the PR that fixes it
also proposes the instruction edit, with the gate M1 requires. The
maintainer merges or rejects it like any diff. Rules are removed the
same way when they cost more than they catch. The `refine` mode is the
periodic sweep for lessons nobody recorded at the time. It reads two
records: the commit history, and the run ledger
(`scripts/run-ledger.sh`), where each build and review run writes the
gates that went red and the findings its reviews raised. A defect caught
and fixed before merge appears only in the ledger.

## Context budget

`AGENTS.md`, `AGENTS.project.md`, and `CLAUDE.md` load into every
session, so the instruction gate caps their combined words (start at
current count plus room; zmNinjaNg sits near 2,200 under a 4,000 cap).
How they load differs by harness. Claude Code reads `CLAUDE.md`, which
imports the other two. Codex reads `AGENTS.md` from the repo root down
and has no import syntax, so it reaches `AGENTS.project.md` only through
the load-order line at the top of `AGENTS.md`; keep that line.
Detail goes to playbooks, which load only for work in their area.
Instruction-following degrades with rule count, so every addition
answers: could a script check this instead?

## Build loop

`gap-trap build "<intent>"` (`reference/build.md`) chains the pieces.
`scripts/scope.sh` picks the steps from the change (docs, small, or
full) and prints each as run or skipped. A docs change skips the issue, the
tests, and the review. A small change skips the issue and the plan, gets one
reviewer, and leaves the range gates to CI where CI must pass. The full
route: intent to ID'd acceptance lines, one question round, a plan,
tests first, the stop gate during work, the range gates, a Standards and
a Spec review in fresh contexts, a PR, and a queued auto-merge for a
low-risk change. Anything else lands on a person with the evidence
attached. In Claude Code a workflow script (`workflows/build.js`) runs
the steps after the questions: it starts each agent and writes each
brief, so the author cannot skip or brief its own review. Other
harnesses follow the same steps from `build.md`. The CI agent loop
(`templates/gates/agent-loop.yml`) is an optional second review and
fixer inside CI.

## Review

Mechanical tasks rely on their gates. Judgment work gets a second agent
against the brief before the next task. Before a PR, one whole-branch
review on two axes in two contexts: Standards (the diff against
contracts and playbooks, skipping what a gate enforces) and Spec (the
diff against the acceptance lines). Findings stay under separate
headings; a change can pass one axis and fail the other.
