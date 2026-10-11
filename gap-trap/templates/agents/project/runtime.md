# Runtime playbook

Read before checking behavior in the running app, or before end-to-end
work. Unit tests prove the logic; this is how an agent sees what a person
would see.

## Environment

One command brings up an isolated copy of the app for the current
worktree, so parallel agents never share a port or a database:

```bash
{{ENV_CMD}} up      # build, start, seed; prints the URL
{{ENV_CMD}} url     # the URL of this worktree's instance
{{ENV_CMD}} logs    # the app's logs since start
{{ENV_CMD}} down    # stop and delete this worktree's data
```

The port and data directory derive from the worktree path, so `up` in two
worktrees gives two instances. `up` is idempotent and fails loudly (non-zero
exit, the failing step named) rather than leaving a half-started app.

## Seed data

{{What `up` seeds: accounts, fixtures, and where they are defined.}}

## Checking behavior

- After a change a person can see, run `up`, exercise the change through
  the UI or API the way the acceptance line describes, and read `logs` for
  errors before claiming it works.
- UI: drive the page with the browser tool the harness provides, and
  assert on what is rendered, not on what the code was meant to render.
- An error in `logs` during the check is a finding even when the page
  looked right.

## Traps that have burned agents

- {{Add one per incident, with the commit hash. Delete this line.}}
