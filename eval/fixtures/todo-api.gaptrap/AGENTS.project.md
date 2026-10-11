# todo-api Project Instructions

Read `AGENTS.md` first. Contracts, project rules, verification, playbooks.
The sanctioned path is the only path; a bypass is a bug even when it works.

## Architecture contracts

### Logging
Owns: every line the server writes to stdout or stderr.
Path: `log` and `setLogSink` (`src/logger.js`).
Never: `console.*`, `process.stdout.write`, or `process.stderr.write` outside the logger.
Gate: `test/gates/instruction-gate.test.ts` (no console calls or raw stdout/stderr writes outside the logger); review for the rest.

### HTTP responses and request bodies
Owns: status codes, JSON response bodies, and reading and parsing request bodies.
Path: `sendJson`, `sendError`, `sendNoContent`, `readJsonBody`, and `HttpError` (`src/http.js`).
Never: `res.writeHead`, `res.end`, or `JSON.parse` outside `src/http.js`; a handler that builds its own error JSON shape.
Gate: `test/gates/instruction-gate.test.ts` (no writeHead, end, or JSON.parse outside the HTTP module); review for the error shape.

### Request input and paging
Owns: checking todo bodies and query parameters at the boundary, and paging every list response.
Path: `validateTodoInput` (`src/validate.js`); `parseIntParam`, `parseBoolParam`, `pageParams`, and `paginate` (`src/query.js`).
Never: reading a query value without these parsers, checking a body field inside a handler, or slicing a list with `.slice` outside `src/query.js`.
Gate: `test/gates/instruction-gate.test.ts` (no list slicing outside the query module); review for inline checks.

## Project rules

- Run commands from the repository root. Run `git config core.hooksPath .githooks` once per clone so the pre-commit gates exist.
- Limits and defaults (title length, page sizes, body size) live in `src/config.js` (C4).
- Data lives in memory in `src/store.js`; routes reach it only through the store's methods.
- Prose people read (docs, commit bodies, PR and issue bodies, review
  comments) is written with the slop-mop skill.

## Verification

```
npm test                          # unit tests, the instruction gate, the ratchet
node scripts/ratchet.mjs          # the ratchet on its own
```

Per commit, run what the change touches; the full set before push or PR.
Ratchet baselines lower with `node scripts/ratchet.mjs --update`, which
refuses to write a rise; raising one is a hand edit to
`.quality-baseline.json` with a reason in the commit message (C7). CI also
runs proven red (P2): `node scripts/proven-red.mjs <base> <head>`. State
completed checks in handoff.

## Playbooks

Read each listed playbook before work in that area.

| Work | Read first |
|---|---|
| Multi-agent or long-running work | `agents/generic/agent-workflows.md` |
| Naming, briefs, docs, proposing work | `agents/project/glossary.md`, `agents/project/out-of-scope.md` |
| Tests | `agents/project/testing.md` |
| The API, storage, and logging | `agents/project/domain-context.md` |

Portable playbooks live in `agents/generic/`; project ones in
`agents/project/`.
