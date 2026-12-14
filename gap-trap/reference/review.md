# Review

Reviews a pull request someone else wrote, with the same gates and the
same two reviews a build run gets. It reports. It never edits the PR's
branch, pushes, approves, or merges.

`/gap-trap review <PR number or URL>`

## Preconditions

Stop and say which one failed:

- The repo has the framework (`AGENTS.project.md`). The Standards review
  judges against its contracts; without it, offer `setup`.
- `gh auth status` passes.

## fetch

Read the PR and fetch its head into a worktree, so the user's checkout
does not move, and check the base out beside it:

```
gh pr view <n> --json number,title,body,state,baseRefName,mergeCommit,isCrossRepository,author,closingIssuesReferences
git fetch origin pull/<n>/head:gt-review-<n>
git worktree add <scratch>/pr-<n> gt-review-<n>
git fetch origin <baseRefName>
git worktree add --detach <scratch>/base-<n> <base>
```

`<base>` is `origin/<baseRefName>` for an open PR. For a merged PR it is
the first parent of the merge commit (`<mergeCommit>^`): the base branch
now holds the change, and a range against it can be empty.

The gate scripts run from the base worktree, never from the PR's: a PR
can edit `scripts/`, and running its copy of a gate is running its code.
The gates directory is `<scratch>/base-<n>/scripts` when that holds
`scope.sh`. When it does not (a repo set up before these gates existed),
use `templates/gates/` in this skill's directory, unadapted, and say so
in the report.

## acceptance

The lines the Spec review judges against, first source that has any:

1. list lines under `## Acceptance` in the PR body;
2. acceptance lines in an issue the PR closes or references;
3. none: the review judges against the PR's title and description, and
   the report says so.

Never write acceptance lines for the author.

## trust

Proven red, the flake check, the mutation smoke, and the combined gate
command run the PR's tests, and so the PR's code, on this machine. Run
them only when the user says this PR's code may run here. A fork PR
(`isCrossRepository`) or an author the user does not name as trusted
gets only the gates that read the diff and the PR body: scope, PR body
check, acceptance trace, tamper, dependency, and docs. The report lists
what was not run and why.

## Runner

- The harness has a `Workflow` tool (Claude Code): call it with
  `scriptPath` set to `workflows/review.js` in this skill's directory and
  `args` of `{pr, dir, base, gates, title, description, acceptance,
  trusted}`, where `dir` is the PR worktree and `gates` the gates
  directory. `/workflows` shows the two phases.
- No `Workflow` tool: do `check` and `review` below yourself. Start the
  two reviewers as subagents, each with only its review text, the
  worktree path, the range, and the acceptance lines.

## check

In the worktree, bare commands (P6), with `PR_TITLE` and `PR_BODY` from
`gh pr view`:

- `sh <gates>/scope.sh <base> HEAD`: the tier, the risk, and the route;
- `pr-body-check`, `acceptance-trace`, `tamper-gate`, `dependency-gate`,
  and `docs-gate` from `<gates>`, over `<base> HEAD`. A gate the
  directory lacks is listed as not run;
- on a trusted PR only: the combined gate command, `proven-red`,
  `flake-check`, and the mutation smoke when a target's module changed.

Record each gate's exit code and the line that says what it found. A red
gate does not stop the review.

## review

Skipped on a `docs` tier PR. Otherwise two reviews in two fresh
contexts: Standards (the diff against contracts and playbooks, skipping
what a gate enforces) and Spec (the diff against each acceptance line:
implemented, missing, or looks implemented but wrong, and behavior
nothing asked for). Each reviewer changes no file and reports only what
it verified in the code.

## report

Show the user, in this order: the verdict (fail when a gate is red or a
finding must be fixed), the route from `scope.sh`, each gate with its
result, the gates not run, then the findings under two headings,
Standards and Spec, never merged or reranked. Each finding names the
file and symbol.

Post nothing unless the user asked for the review to be posted. Then
post it as one PR comment (`gh pr comment <n> --body-file <file>`),
written to P10 (with slop-mop when it is installed) and ending with the agent footer the project rules
give. Never `gh pr review --approve` and never `gh pr merge`: P8 leaves
both to a person.

## ledger

Record the review, from the user's checkout:

```
sh scripts/run-ledger.sh add mode=review ref='#<n>' tier=<tier> risk=<risk> \
  status=<pass|fail> red=<gate,gate> standards=<count> spec=<count> \
  finding='<axis>: <where>: <problem>'
```

One `finding` per must-fix finding. When the repo has no
`scripts/run-ledger.sh`, run the copy in this skill's `templates/gates/`.

## cleanup

`git worktree remove` both worktrees, then `git branch -D gt-review-<n>`.
