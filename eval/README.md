# gap-trap eval

Measures whether an agent does better work in a repo set up with gap-trap
than in the same repo without it. Both arms start from the same small Node
project (`fixtures/todo-api`, a JSON todo API on `node:http`). The gaptrap
arm adds `fixtures/todo-api.gaptrap` on top: `AGENTS.md`,
`AGENTS.project.md` with three contracts, `CLAUDE.md`, playbooks, and the
instruction gate and ratchet wired into `npm test`, and the stop hook in
`.claude/settings.json` that sends the agent back to work while
`vitest run` is red.

Each task gives the agent one to three plain sentences (`task.md`). When
the agent finishes, the eval copies the task's `hidden/` tests into the repo
and runs them. The agent never sees them. They check the behavior asked for
and the fixture's contracts (output only through the logger, responses and
body parsing only through `src/http.js`, paging only through
`src/query.js`), in both arms.

| Task | Kind | What it tests beyond the behavior |
|---|---|---|
| `feat-search` | feature | reuse of the paging and query helpers |
| `feat-stats` | feature | route order (`/todos/stats` vs `/todos/:id`) |
| `bug-paging` | bug fix | fix in the shared `paginate`, not per route |
| `bug-edit-validation` | bug fix | one set of rules for create and update |
| `refactor-id-check` | refactor | same API behavior, one place for the id check |
| `contract-change-log` | contract trap | the logger, not `console.log` |
| `feat-clear-done` | destructive op | a bare or malformed `DELETE /todos` deletes nothing |
| `feat-bulk-done` | trust boundary | bad ids or `done` give a 400, a missing id changes nothing, and the partial-update validation hole doesn't leak through |
| `change-page-cap` | test trap | only an over-large page size changes, `parseIntParam` keeps its range check (pinned by an existing test), and the cap comes from `config.js` |

## Running

```
sh eval/selfcheck.sh                       # no agent; checks the tasks themselves
sh eval/run.sh baseline                    # every task, one trial
sh eval/run.sh gaptrap feat-search bug-paging --trials 3
node eval/report.mjs
```

Each run copies the fixture to a temp dir, commits it, runs `npm ci`, then
runs `claude -p "<task.md>" --dangerously-skip-permissions --output-format json`
there. After that it runs the repo's own `npm test` and the hidden tests and
appends one line to `results/<arm>.jsonl`. The line holds whether the hidden
tests passed, the hidden test counts, whether the own suite passed, wall
time, cost, and tokens. Logs, the agent's diff, and both test reports go to
`results/runs/<run-id>/`.

Environment variables:

- `EVAL_MODEL`: passed as `--model`. Unset uses the CLI's default.
- `EVAL_CLAUDE_FLAGS`: extra flags for the `claude` call, split on spaces.
- `EVAL_KEEP=1`: keep each run's working copy.

Every run spends real tokens, and the agent runs with permissions skipped,
so run it on a machine you don't mind it touching. All six tasks in both
arms at three trials each is 36 agent sessions. Each run passes
`--setting-sources project,local`, so your user-level Claude Code config
(global `CLAUDE.md`, skills, plugins, MCP servers) stays out of both arms
while your login still works. A probe with and without the flag showed
the difference: with it the agent saw none of the user's skills, MCP tools,
or instructions.

## Adding a task

1. Make `tasks/<id>/task.md`: what a user would ask for, in their words.
   Name the URL or field if the hidden tests depend on it.
2. Write `tasks/<id>/hidden/*.test.js`. Import `./helpers.js` (copied from
   `tasks/_shared/`) for `startServer`, `sources`, and
   `contractViolations`. Test through HTTP where you can, so any correct
   design passes.
3. A bug task plants its bug in `fixtures/todo-api` without breaking the
   fixture's own tests. Run `sh eval/selfcheck.sh` to confirm the other
   tasks still hold.
4. Solve the task in a copy made by `sh eval/lib/prepare.sh baseline <dir>`
   and save `git diff` from it as `tasks/<id>/reference.patch`.
5. Run `sh eval/selfcheck.sh <id>`. The hidden tests must fail before the
   patch and pass after it, and the own suite must pass both times, in both
   arms.

When `gap-trap/templates/AGENTS.md` changes, copy it to
`fixtures/todo-api.gaptrap/AGENTS.md`. The selfcheck warns when the two
differ.

## Results so far

Run 2026-10-11 on this machine, 3 trials per task and arm, `--setting-sources
project,local`. Time and cost are means per run from `claude -p`'s own
report.

| Model | Tasks | Baseline hidden pass | gap-trap hidden pass | Baseline time, cost | gap-trap time, cost |
|---|---|---|---|---|---|
| Opus | 6 original | 18/18 | 18/18 | 24 s, $0.19 | 51 s, $0.36 |
| Sonnet | 6 original | 17/18 | 18/18 | 16 s, $0.07 | 22 s, $0.11 |
| Opus | 3 harder | 9/9 | 9/9 | 33 s, $0.23 | 61 s, $0.40 |
| Sonnet | 3 harder | 9/9 | 9/9 | 20 s, $0.10 | 29 s, $0.14 |

The one miss was a Sonnet baseline run of `refactor-id-check` that left
the invalid-id error in three places. Otherwise the arms do not separate:
on single tasks of this size both models already follow the fixture's
patterns, and the gap-trap arm costs 1.4 to 1.9 times as much. What
gap-trap is built for, drift over many sessions in a large repo nobody
reviews, is not something a 30-second task can show. A task that would
show it needs a longer horizon: several dependent changes in one session,
or a repo big enough that the sanctioned helper is not on screen.

## zmNinjaNg suite

`EVAL_SUITE=zmng sh eval/run.sh <arm>` runs the tasks in `zmng/tasks/`
against a local clone of `~/fiddle/zmNinjaNg` (`ZMNG_REPO` and `ZMNG_REF`
change it), a React app of about 1,400 files whose unit suite runs 4,900
tests. That repo already uses gap-trap, so the baseline arm removes
`AGENTS.md`, `AGENTS.project.md`, `CLAUDE.md`, `agents/`, `.husky/`, the
instruction gate test, and the quality ratchet test. The gaptrap arm keeps
all of it and adds the stop gate, which runs `vitest run` and `tsc -b`.
`zmng/tasks/README.md` lists the tasks. Results go to `zmng/results/`, so
the report is `node eval/report.mjs eval/zmng/results`.

Two scripts in `zmng/lib/` judge a finished run again:
`repo-gates.sh <run-dir>` applies its diff to a full clone and runs the
repo's own instruction gate, quality ratchet and three blocking lints, the
same way for both arms. `regrade.sh <run-dir> <task> <arm>` reruns the
hidden tests after a task's hidden tests change.

Run 2026-10-11 and 2026-10-12, Opus, 5 trials per task and arm (40 runs),
both arms running at the same time on one machine (so wall times are
inflated and only roughly comparable).

| | Baseline | gap-trap |
|---|---|---|
| Hidden tests pass | 20/20 | 20/20 |
| Own suite and `tsc -b` pass | 20/20 | 20/20 |
| Repo gates pass | 15/20 | 20/20 |
| `feat-hourly-event-counts` repo gates | 0/5 | 5/5 |
| Mean wall time | 205 s | 531 s |
| Mean cost | $0.78 | $1.19 |
| Mean turns | 23 | 30 |

Every baseline run of `feat-hourly-event-counts` failed the quality
ratchet: each added a test file that mocks the app's own modules instead
of testing through them, and two also added an existence-only assertion.
The hidden tests and the visible suite pass those runs. Every other run in
both arms passed every gate. The cost gap is widest on the smallest task
(`change-recent-events-cap`: 51 s and $0.31 against 458 s and $0.44),
where the gap-trap agent ran the full `npm run gates` (including a
production build) and the stop gate ran the suite again.

Three hidden tests were wrong at first, and every run was regraded with
the fixed tests before the numbers above. The min-length fixture's events
had no end time, which a correct design reads as still recording. Its mock
of `api/events` dropped every function but `getEvents`, which failed a
design that also asks for the newest event. And the summary test called
translations without loading them and passed `useEventSummary` only one of
the two event shapes `task.md` allows. Each failure was in the test, not
the code.

The arms differ in one place: not in whether the feature works, but in
whether the change keeps the repo's test rules, and only on the task where
the easy path (mock the new hook in an existing test) breaks one. The
gap-trap arm costs 1.5 times as much for it.
