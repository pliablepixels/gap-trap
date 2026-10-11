# todo-api domain context

Verified project facts for writing code: API quirks, platform behavior,
and approaches that already failed. Read before working on the subsystem
it covers. New entries arrive through the self-improvement protocol
(AGENTS.md M5) when a session learns a durable fact the hard way. Entries
carry no personal data, hostnames, or addresses. Each entry cites the
commit hash behind it; the instruction gate checks the hash exists.

## Routing

- The server takes the first route in `createRoutes` whose pattern and
  method match. `/todos/:id` matches any single path segment, so a fixed
  path such as `/todos/something` must be listed before it.

## Storage

- The store hands out copies. Changing a returned todo changes nothing;
  call `update`.

## Logging

- Log lines are JSON on stderr at `info` and above by default
  (`LOG_LEVEL` changes it). Tests capture them with `setLogSink`.
