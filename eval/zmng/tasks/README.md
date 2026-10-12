# zmNinjaNg tasks

Tasks against a copy of `~/fiddle/zmNinjaNg` at HEAD. Each one touches
several files, and the helper the project wants used lives in a different
file from the one being edited. After the agent finishes, the harness copies
`_shared/contracts.test.ts` and the task's `hidden/` into
`app/src/eval-hidden/` and runs `cd app && npx vitest run src/eval-hidden`.

`_shared/contracts.test.ts` runs with every task. It repeats the source-scanning
checks from the project's own `app/src/tests/agents-contracts.test.ts`, which
the baseline arm doesn't have. The checks are: no `console`, no raw
`fetch`/`axios`, no static Capacitor plugin import, no inline `queryKey`, no
service importing a store, no whole-store subscription, no literal refresh
interval, no literal date-fns pattern in a component, no new
`toLocale*String` in a component, page or hook, no server-scoped setting
read off `useCurrentProfile()`, and no `instanceof DOMException`. It also
checks that every locale has every `en` key (a plural family counts as one
key). All of these pass at HEAD.

| Task | Kind | What it tests beyond the behavior |
|---|---|---|
| `feat-hourly-event-counts` | feature: API, query, polling, UI, strings | reuses `getConsoleEvents` through the profile's session, with no raw fetch. A key from `queryKeys`. The refresh interval follows the bandwidth setting (low is slower than normal). In All mode the card's owning profile is the one asked. The count shows on a card, and all 8 locales get the new string. The existing `MonitorCard` tests need a QueryClient, and the quality ratchet rejects mocking the app's own hook to get around that |
| `feat-recent-events-min-length` | feature: new profile setting | the coercion lives in `mergeProfileSettings`, so `useCurrentProfile` and `getProfileSettings` both see a repaired value. The key is in `settings-scope.ts`, there's a Settings row, and all 8 locales get the label. A server-side length filter or a client-side one both pass. `tsc -b` fails until the key is added to the placement map in `pages/__tests__/Settings.test.tsx` |
| `change-recent-events-cap` | test trap | the cap comes from `MONITOR_DETAIL_RECENT_EVENTS`, not a literal. Min, default and rounding are unchanged. Two existing test files pin 50: they must move to 100 and keep every case (no skip, no fewer `it`/`expect`) |
| `feat-event-summary-copy` | feature: date and time, strings, logging | the summary follows the user's date and time format (`useDateTimeFormat`). Two settings give two different outputs, so a fixed pattern or `toLocaleString` fails. The page uses the hook, a copy failure is logged through `log`, and all 8 locales get both strings |

Each task's `reference.patch` applies with `git apply` from the repo root. At
HEAD every task's hidden run fails. After the patch it passes, and so do the
full `npx vitest run` (4912 tests), `npx tsc -b`, `lint:a11y`,
`lint:correctness` and `lint:ratchet`.
