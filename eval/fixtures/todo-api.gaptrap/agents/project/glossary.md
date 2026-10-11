# Glossary

One name per concept, for code identifiers, briefs, docs, and commit
messages. Each entry says what the thing is, not what it does, and lists
the words to stop using for it.

## Process

**Contract**:
An architecture entry in `AGENTS.project.md`: what it owns, the sanctioned
path, forbidden bypasses, and its gate.
_Avoid_: architecture rule, architecture convention

**Gate**:
A command that fails a commit, push, or CI run when a rule breaks.
_Avoid_: blocking check, guard script

**Proven red**:
A new test that was run against the pre-change code and shown to fail there.
_Avoid_: verified failing, shown failing

## todo-api

**Todo**:
One item: `id`, `title`, `done`, `createdAt`, `updatedAt`.
_Avoid_: task, item, entry

**Page**:
The object a list endpoint returns: `items`, `page`, `pageSize`, `total`.
_Avoid_: batch, chunk
