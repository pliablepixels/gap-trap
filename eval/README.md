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
