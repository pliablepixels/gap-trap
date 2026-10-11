# Discovery

Output: a plan file in your scratch directory with the sections below.
Every claim in it is verified by a command you ran. Do not guess a
symbol name; grep it.

## 1. Stack and commands

Record, with the file that proves each:

- Languages and the primary one (by file count under the source dirs).
- Package manager and the working directory the commands run from (a
  monorepo may have several; pick the one agents will edit). The
  manifest names the stack:

  | Manifest | Stack | Test | Lint / vet | Type or build |
  |---|---|---|---|---|
  | `package.json` | Node | `npm test` (vitest, jest) | `eslint .` | `tsc --noEmit` |
  | `pyproject.toml`, `setup.py`, `requirements.txt` | Python | `pytest` | `ruff check .` | `mypy` |
  | `go.mod` | Go | `go test ./...` | `go vet ./...`, `golangci-lint run` | `go build ./...` |
  | `Cargo.toml` | Rust | `cargo test` | `cargo clippy` | `cargo build` |
  | `pom.xml`, `build.gradle*` | Java, Kotlin | `mvn test`, `gradle test` | checkstyle, detekt | compile step |
  | `Gemfile` | Ruby | `rspec` | `rubocop` | none |
  | `*.csproj`, `*.sln` | .NET | `dotnet test` | analyzers | `dotnet build` |
  | `composer.json` | PHP | `phpunit` | `phpstan` | none |
  | `Package.swift` | Swift | `swift test` | swiftlint | `swift build` |
  | `CMakeLists.txt`, `Makefile` | C, C++ | `ctest` | clang-tidy | build |

  Confirm each command by running it once; the plan records the output
  line that proves it.
- Test runner and its single-run command. Lint command(s). Type check.
  Build. One combined "gates" command exists? If not, you will add one.
  Run each once and record whether it is green today; a red build or
  lint goes to the top of the confirm step.
- Node: a committed lockfile (`npm ci` in CI needs one) and `@types/node`
  when the gate file will import `node:*` under a strict type check.
- CI provider and workflow files. Branch protection (`gh api
  repos/{owner}/{repo}/branches/{default}/protection` when `gh` works).
  Pre-commit hooks (husky, pre-commit, lefthook).
- Existing instruction files: `AGENTS.md`, `CLAUDE.md`, `.cursorrules`,
  `.github/copilot-instructions.md`, `CONTRIBUTING.md`. Record each
  path; section 4 sorts their rules.
- Always-loaded files outside the repo: `~/.codex/AGENTS.md` and
  `~/.claude/CLAUDE.md`. They are not migrated and not edited. Record a
  prose-style rule there that conflicts with P10, such as a terse or
  compressed house style, because setup names it in the report and the
  prose this run writes will otherwise follow it.
- Docs: user docs, developer docs, ADRs, and where they live.
- How to run the app: a dev server, docker compose, a seed script. Run
  it once. Record the command, the port, where logs go, and whether two
  copies can run side by side (port and data directory configurable).
  This is what `agents/project/runtime.md` and its `up` script build on.
- Related-test command for the stop gate: `vitest related`, `jest
  --findRelatedTests`, `pytest --testmon` (installed?), Go packages of
  the changed files. Time one run; the stop gate's set should stay
  under about a minute.
- Import-graph tool for the stack already installed (dependency-cruiser,
  import-linter, ArchUnit, golangci-lint depguard). A contract about who
  may import whom uses it instead of `Gate: review`.
- GitHub plan features: whether secret scanning and CodeQL default setup
  can be turned on (`gh api repos/{owner}/{repo} --jq
  .security_and_analysis`).

## 2. History probes

Count with `git rev-list --count HEAD`, never a piped `wc`. The revert
probe runs at any commit count; the fix-chain and churn statistics need
about 50 commits to mean anything.

- Reverts: `git log --grep=revert -i --oneline`. Each is a paid
  experiment; the lesson is what not to retry, and its subject line is
  the first `domain-context.md` entry even in a six-commit repo.
- Fix chains: `git log --format=%s | grep -oE '^fix\(([^)]+)\)' | sort |
  uniq -c | sort -rn`. A scope with many fixes is one misunderstanding
  coming back.
- Churn files: files touched most by fix commits. Read the fix bodies.
- Same-day fix pairs: a PR followed by a fix within a day is a review
  gap.

Each probe yields candidate `domain-context.md` entries (one fact, the
hashes behind it) and candidate contracts (a recurring class).

## 3. Contract candidates

A contract exists where the code has one sanctioned path. Find them:

- **Wrappers with bypasses.** A module that wraps a platform API and
  raw uses of the same API elsewhere. Grep the raw API, list the files.
  The wrapper is the Path, the raw uses are today's violations, and the
  grep is the gate. What to grep for by concern:

  | Concern | Raw API to grep | Wrapper looks like |
  |---|---|---|
  | HTTP | `fetch(`, `axios`, `requests.`, `httpx.`, `http.Get`, `http.NewRequest`, `reqwest::`, `HttpClient` | `lib/http`, `httpx/client.go`, `net/client.rs` |
  | Logging | `console.`, `print(`, `fmt.Print`, `log.Print`, `println!`, `System.out` | `logger`, `logx`, `tracing` setup |
  | Settings, env | `localStorage`, `os.environ`, `os.Getenv`, `env::var`, `System.getenv` | `settings`, `config` |
  | Database | driver calls (`cursor.execute`, `sql.Open`, `db.Query`, `sqlx::query`) outside a repository layer | `repo/`, `store/`, `dao/` |
  | Auth, secrets | token strings in URLs or logs, `Authorization:` built by hand | one token helper |
  | Time, sleep | `time.sleep`, `time.Sleep`, `setTimeout` in tests | a clock or an awaited condition |
- **Fan-in modules.** Modules imported from many places (count
  importers). Each is a concern something owns.
- **Security paths.** Token storage, auth refresh, secrets in logs or
  URLs. These get a contract even without a violation.
- **State.** The store or context library and its subscription rules.
- **Recurring fix scopes** from the history probes.

For each candidate write the four lines with real names, then grep every
name in `Path:` to confirm it exists. Rank by violations today and by
blast radius. Take at most six for setup. Note which Never clauses a
text search can settle (those get a grep gate) and which cannot (`Gate:
review`).

## 4. Migrated rules

Skip when section 1 found no instruction file. Otherwise read every
file found and split it into single rules: one statement, one
imperative, one fact. A rule that is already a template rule (a G, P,
C, I, or M line in `templates/AGENTS.md`) is a duplicate. Sort the rest
by what the codebase confirms:

| Rule says | Disposition | Where it lands |
|---|---|---|
| Use X, never Y, for one subsystem, and X exists in the tree | contract | section 3, ranked with the other candidates |
| A do or do-not with no single owner | project rule | `AGENTS.project.md` project rules, with a gate |
| A fact about an API, a quirk, a decision, a term | playbook | `agents/project/domain-context.md` or `glossary.md`, verbatim |
| A test, lint, or build command | command | section 1, if it matches what runs today |
| Prose about the project, tone, or the reader | dropped | nowhere; list it so the user sees it go |

Every contract and project rule gets a gate the same way refine does:
grep the Never clause or the rule. Clean today: a zero-tolerance grep
in the instruction gate. Violations today: a ratchet counter at that
count. No text search settles it: `Gate: review`. A rule that names a
path or symbol that no longer exists is reported, not migrated.

Write the table into the plan with the source file and line for each
row. It goes on the confirm list next to the contracts.

## 5. Gate plan

For each gate in `reference/gates.md`, record: applies here (yes/no and
why), the file it will live in, the command that runs it, and the
scratch violation that will prove it red.

## 6. Questions for the user

Only what discovery could not settle: which of two test commands is
canonical, whether a candidate contract's bypasses are deliberate,
whether CI secrets exist for integration tests. If nothing is open,
say so and proceed after showing the plan.
