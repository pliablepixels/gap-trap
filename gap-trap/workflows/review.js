export const meta = {
  name: 'gap-trap-review',
  description: 'Review a pull request with the gap-trap gates and a Standards and a Spec review; reports, never fixes or merges',
  whenToUse: 'Started by `/gap-trap review <PR>` after the PR is checked out in a worktree.',
  phases: [
    { title: 'check', detail: 'scope.sh for the route, then the range gates' },
    { title: 'review', detail: 'Standards and Spec in two fresh contexts' },
  ],
}

// gap-trap review as a Claude Code workflow (reference/review.md). The
// session that ran `/gap-trap review` has fetched the PR into a worktree and
// read its acceptance lines. This script runs the checks and the two reviews
// and returns what they found. No agent here changes a file, pushes, comments,
// or merges; the session shows the result to the user.
//
// args: { pr, dir, base, gates, title, description,
//         acceptance: ['[A1] ...'], trusted: boolean }
// `dir` is the worktree holding the PR head. `gates` is a directory holding
// the gate scripts as the base branch has them, outside `dir`: a PR can edit
// scripts/, and a review that ran the PR's own copy of a gate would be
// running the PR's code. `trusted` is true only when the
// user said the PR's code may run on this machine: proven red, the flake
// check, the mutation smoke, and the combined gate command all run the PR's
// tests, and a stranger's tests are a stranger's code. Without it only the
// gates that read the diff and the PR body run.
// Returns { status, verdict: 'pass'|'fail', tier, risk, route, gates, red,
//           skipped, standards, spec, judged_against, note }.
//
// The two review prompts are the ones in build.js; change them together.

const a = args || {}
const stop = (why) => { log(`review: stopped: ${why}`); return { status: 'stopped', why } }
if (!a.pr) return stop('no PR given')
if (!a.dir) return stop('no checkout directory given; fetch the PR into a worktree first')
if (!a.base) return stop('no base ref given')
if (!a.gates) return stop('no gates directory given; the gate scripts must come from the base branch, not from the PR checkout')

const acceptance = Array.isArray(a.acceptance) ? a.acceptance : []
const HERE = `Work in the directory ${a.dir}, a worktree holding the head of PR #${a.pr}. The base is \`${a.base}\`. Change no file, push nothing, and post nothing.`

const CHECK = {
  type: 'object',
  properties: {
    tier: { type: 'string', enum: ['docs', 'small', 'full'] },
    risk: { type: 'string', enum: ['low', 'high'] },
    route: { type: 'string' },
    gates: {
      type: 'array',
      items: {
        type: 'object',
        properties: { gate: { type: 'string' }, exit: { type: 'number' }, line: { type: 'string' } },
        required: ['gate', 'exit', 'line'],
      },
    },
  },
  required: ['tier', 'risk', 'route', 'gates'],
}
const FINDINGS = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: { where: { type: 'string' }, problem: { type: 'string' }, must_fix: { type: 'boolean' } },
        required: ['where', 'problem', 'must_fix'],
      },
    },
  },
  required: ['findings'],
}

// ---- check -----------------------------------------------------------------
const RUNS_CODE = ['the combined gate command', 'proven red', 'flake-check', 'mutation smoke']
const skipped = a.trusted ? [] : [...RUNS_CODE]
if (skipped.length) log(`review: not run, because they execute the PR's code: ${skipped.join(', ')}`)
phase('check')
const checked = await agent(
  `${HERE}\n\nYou run checks and report. Run each command bare, with no pipe, and read its exit code (AGENTS.md P6). Set PR_TITLE and PR_BODY from \`gh pr view ${a.pr} --json title,body\`.
The gate scripts are in ${a.gates}, the base branch's copies. Run those, never a script under this worktree's own scripts/ directory.
1. \`sh ${a.gates}/scope.sh ${a.base} HEAD\`. Copy its whole output into \`route\`, and its tier and risk into \`tier\` and \`risk\`.
2. Over the range ${a.base} HEAD, each of these that exists: ${['pr-body-check', 'acceptance-trace', 'tamper-gate', 'dependency-gate', 'docs-gate'].map((g) => `${a.gates}/${g}.sh`).join(', ')}. Report one that does not exist as exit 127 with the line "not installed".${a.trusted ? `
3. The PR's code may run here: also the combined gate command from the Verification block of AGENTS.project.md, proven red, flake-check, and the mutation smoke when .mutation-targets names a changed module.` : `
Run nothing else. In particular run no test, build, or install: this PR's code is not trusted on this machine.`}
Return one entry in \`gates\` per command after scope.sh: its name, its exit code, and the one line of its output that says what it found.`,
  { label: 'check', phase: 'check', schema: CHECK, effort: 'low' },
)
if (!checked) return stop('the check agent returned nothing')
// Exit 127 is a gate the base does not have. That is the repo's gap, not a
// defect in this PR, so it is listed as not run.
for (const g of checked.gates) if (g.exit === 127) skipped.push(`${g.gate} (not installed)`)
const red = checked.gates.filter((g) => g.exit !== 0 && g.exit !== 127).map((g) => `${g.gate}: exit ${g.exit}: ${g.line}`)
const head = { tier: checked.tier, risk: checked.risk, route: checked.route, gates: checked.gates, red, skipped }

// ---- review ----------------------------------------------------------------
if (checked.tier === 'docs') {
  log('review: skip review: no code changed')
  return { status: 'done', verdict: red.length ? 'fail' : 'pass', ...head, standards: [], spec: [], note: 'docs-only PR: the gates ran and no code review applies' }
}
const judged = acceptance.length
  ? 'the acceptance lines'
  : 'the PR title and description: it has no acceptance lines'
const against = acceptance.length
  ? `each acceptance line below. For each line say whether it is implemented, missing, or looks implemented but wrong, quoting the line.\n${acceptance.map((l) => `- ${l}`).join('\n')}`
  : `what the PR says it does, since it has no acceptance lines. Say what is claimed and missing, or looks implemented but wrong.\nTitle: ${a.title || ''}\nDescription:\n${a.description || ''}`
const REVIEW = `${HERE}\n\nYou did not write this code. Review the diff of \`${a.base}...HEAD\`. Report only findings you verified in the code, each with where it is and what is wrong. Set must_fix only on a finding that has to be fixed before merge.`
phase('review')
const [standards, spec] = await parallel([
  () => agent(`${REVIEW}\n\nStandards review: judge the diff against AGENTS.md, the contracts in AGENTS.project.md, and the playbooks they list. Skip anything a gate already enforces.`,
    { label: 'review:standards', phase: 'review', schema: FINDINGS }),
  () => agent(`${REVIEW}\n\nSpec review: judge the diff against ${against}\nAlso report behavior the diff adds that nothing asked for.`,
    { label: 'review:spec', phase: 'review', schema: FINDINGS }),
])
if (!standards || !spec) return { ...stop('a reviewer returned nothing, so the change is unreviewed'), ...head }
const must = [...standards.findings, ...spec.findings].filter((f) => f.must_fix)
return {
  status: 'done',
  verdict: red.length || must.length ? 'fail' : 'pass',
  ...head,
  standards: standards.findings,
  spec: spec.findings,
  judged_against: judged,
}
