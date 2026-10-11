# Out of scope

Requests the maintainer has declined, with the reason, so nobody re-opens
or re-proposes them without new evidence. Check this before suggesting a
feature (P1).

- A database or file persistence. The store is in memory on purpose; the
  API is a small service for tests and demos.
- Runtime dependencies (express, a validation library). `node:http` and
  the helpers in `src/` cover the API.
