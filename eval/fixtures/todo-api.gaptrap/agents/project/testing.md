# Testing playbook

Read before writing or changing tests.

## Test design

- Test outcomes a client sees: status codes, response bodies, changed
  data, errors, and edge cases. Never existence-only assertions such as
  `toBeDefined()` (C6).
- Name the seam under test before writing a test: the highest interface
  that reaches the behavior, ideally one. For routes that is the HTTP
  server, started with `startServer` in `test/helpers.js`; for helpers in
  `src/query.js` and `src/validate.js`, the function itself. Do not mock
  the repo's own modules.
- Prove red before green: run the new test against the pre-change code
  and show it fail (`node scripts/proven-red.mjs <base> <head>`; CI runs
  it on every PR). A bug fix starts with that red command, shown, before
  any code is read for a theory.
- A new gate assertion (anything under `test/gates/`) is proven red
  against a scratch violation, then the scratch is removed in the same
  commit.
- To check log output, capture it with `setLogSink` and restore the
  previous sink in `afterEach`.

## Commands

```bash
npm test
npx vitest run test/api.test.js   # one file
```
