export const meta = {
  name: 'gap-trap-build',
  description: 'Build one change through the gap-trap route: tests first, gates, a review the author did not brief, then a PR',
  whenToUse: 'Started by `/gap-trap build` after the acceptance lines are settled. Not for setup or refine.',
  phases: [
    { title: 'plan', detail: 'full tier only: split the work into tasks' },
    { title: 'work', detail: 'branch, tests first, implement, docs, stop gate: one agent per task' },
    { title: 'check', detail: 'full gates, scope.sh for the final route, the range gates' },
    { title: 'review', detail: 'Standards and Spec in two fresh contexts; one fix wave' },
    { title: 'land', detail: 'push, PR, auto-merge at low risk or the needs-human label' },
  ],
}

// gap-trap build as a Claude Code workflow (reference/build.md). The session
// that ran `/gap-trap build` has already checked the preconditions, settled
// the acceptance lines with the user, and named a provisional tier. This
// script does the rest. It, and not the agent that writes the code, decides
// which steps run, writes every brief, and holds the acceptance lines, so the
// author cannot skip the review, soften its brief, or move a line to fit the
// code.
//
// args: { intent, tier: 'docs'|'small'|'full', acceptance: ['[A1] ...'],
//         issue: number|null, base: 'main' }
// Returns { status: 'done'|'stopped', step, why, tier, risk, route, steps,
//           red, review, pr }.
// `steps` lists every route step as run or skip with a note, for the report.
// `red` holds every gate failure seen during the run, fixed later or not, and
// `review` the finding counts and the must-fix findings; the session records
// both in the run ledger, since a finding fixed here leaves no commit.
//
// The script has no shell. Agents run the gate scripts and report exit codes;
// the pre-commit hook, the stop gate, and CI run the same gates again.
// ponytail: one agent per task, in order, on one branch. Parallel tasks need
// a worktree each and a merge step; add them when full-tier runs are slow.

const a = args || {}
const TIERS = ['docs', 'small', 'full']
const steps = []
const ran = (step, note) => { steps.push({ step, state: 'run', note }); log(`build: ${step}: ${note}`) }
const skip = (step, note) => { steps.push({ step, state: 'skip', note }); log(`build: skip ${step}: ${note}`) }
let tier = a.tier
let risk = null
let route = null
const red = []
const review = { standards: 0, spec: 0, must: [] }
const stop = (step, why) => { log(`build: stopped at ${step}: ${why}`); return { status: 'stopped', step, why, tier, risk, route, steps, red, review } }

const acceptance = Array.isArray(a.acceptance) ? a.acceptance : []
if (!a.intent) return stop('args', 'no intent given')
if (!TIERS.includes(tier)) return stop('args', `unknown tier '${tier}', use docs, small, or full`)
if (tier !== 'docs' && !acceptance.length) return stop('args', 'a code change needs acceptance lines; settle them with the user before the workflow starts')

const base = a.base || 'main'
const lines = acceptance.length ? acceptance.map((l) => `- ${l}`).join('\n') : '(none: docs-only change)'
const CONTEXT = `Intent: ${a.intent}
Issue: ${a.issue ? `#${a.issue}` : 'none'}
Base branch: ${base}
Acceptance lines (fixed; never edit one to match the code):
${lines}`
const LIMITS = `Never edit a gate script, a baseline, a CI file, or an instruction file, and never delete, skip, or weaken a test. If the only way forward is one of those, or a contract bypass, change nothing more and return ok=false with the reason.`

const RESULT = { type: 'object', properties: { ok: { type: 'boolean' }, summary: { type: 'string' } }, required: ['ok', 'summary'] }
const WORK = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    summary: { type: 'string' },
    steps: { type: 'array', items: { type: 'object', properties: { step: { type: 'string' }, note: { type: 'string' } }, required: ['step', 'note'] } },
  },
  required: ['ok', 'summary', 'steps'],
}
const PLAN = {
  type: 'object',
  properties: {
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, brief: { type: 'string' }, acceptance: { type: 'array', items: { type: 'string' } } },
        required: ['title', 'brief', 'acceptance'],
      },
    },
  },
  required: ['tasks'],
}
const CHECK = {
  type: 'object',
  properties: {
    green: { type: 'boolean' },
    tier: { type: 'string', enum: TIERS },
    risk: { type: 'string', enum: ['low', 'high'] },
    route: { type: 'string' },
    body: { type: 'string' },
    failures: { type: 'array', items: { type: 'string' } },
  },
  required: ['green', 'tier', 'risk', 'route', 'body', 'failures'],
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
const LAND = { type: 'object', properties: { ok: { type: 'boolean' }, summary: { type: 'string' }, pr: { type: 'string' } }, required: ['ok', 'summary'] }

if (tier !== 'docs') ran('acceptance', `${acceptance.length} line(s), settled before the workflow started`)

// ---- plan ------------------------------------------------------------------
let tasks =[{ title: a.intent, brief: 'The whole change.', acceptance: [] }]
if (tier === 'full') {
  phase('plan')
  const plan = await agent(
    `${CONTEXT}\n\nSplit this work into tasks, in the order they must land. Split only where the work spans contracts in AGENTS.project.md or more than a few files; one task is a fine answer. Each task names the acceptance IDs it carries, and every ID is carried by a task. Read the code the intent touches first. Change no file.`,
    { label: 'plan', phase: 'plan', schema: PLAN },
  )
  if (!plan || !plan.tasks.length) return stop('plan', 'the plan agent returned no tasks')
  tasks = plan.tasks
  ran('plan', `${tasks.length} task(s): ${tasks.map((t) => t.title).join('; ')}`)
} else {
  skip('plan', `${tier} tier: one task`)
}

// ---- work ------------------------------------------------------------------
const branch = a.issue ? `gt/${a.issue}-<slug>` : 'gt/<slug>'
const WORK_STEPS = tier === 'docs'
  ? `- implement: make the documentation change.
- gates: run \`sh scripts/stop-gate.sh\` before each commit.`
  : `- tests-first: one test or more per acceptance ID this task carries, the ID in the test name. Run them on the unchanged code and read the red: an assertion failure, not only a missing symbol. Commit them as \`test:\` before any implementation.
- implement: the change, through the contracts in AGENTS.project.md. First count the code lines of each file you will add to; a file within 40 lines of the C2 limit gets the new code in a new module, so the ratchet does not send the work back.
- docs: update the docs this change makes wrong or incomplete (agents/project/documentation.md). When none change, put a \`Docs: none, <why>\` line in the commit message.
- gates: run \`sh scripts/stop-gate.sh\` before each commit.`
phase('work')
for (let i = 0; i < tasks.length; i++) {
  const t = tasks[i]
  const first = i === 0
    ? `- branch: create and switch to a branch named \`${branch}\` off \`${base}\`, with a short slug for the intent.`
    : `- branch: stay on the gt/ branch the earlier tasks used.`
  const carried = t.acceptance.length ? `Acceptance IDs this task carries: ${t.acceptance.join(', ')}.` : 'This task carries every acceptance line above.'
  const work = await agent(
    `${CONTEXT}\n\nTask ${i + 1} of ${tasks.length}: ${t.title}\n${t.brief}\n${tier === 'docs' ? '' : carried}\n\nDo these steps in this order, and no others:\n${first}\n${WORK_STEPS}\n\nCommit your work. Return one entry per step you did, with a one-line note of what it produced. ${LIMITS}`,
    { label: `work:${i + 1}`, phase: 'work', schema: WORK },
  )
  if (!work || !work.ok) return stop('implement', `task ${i + 1} (${t.title}): ${work ? work.summary : 'the work agent returned nothing'}`)
  for (const s of work.steps) ran(s.step, tasks.length > 1 ? `task ${i + 1}: ${s.note}` : s.note)
}
if (tier === 'docs') {
  skip('acceptance', 'no behavior change, so no issue (P1)')
  skip('tests-first', 'no code changed')
  skip('docs', 'the change is the docs')
}

// ---- check -----------------------------------------------------------------
// One agent runs every script and reports. It writes no code, so it runs at
// low effort.
const check = () => agent(
  `${CONTEXT}\n\nYou run checks and report. Change no tracked file. Run each command bare, with no pipe, and read its exit code (AGENTS.md P6).
1. The combined gate command from the Verification block of AGENTS.project.md.
2. \`sh scripts/scope.sh ${base} HEAD\`. Copy its whole output into \`route\`, and its tier and risk into \`tier\` and \`risk\`.
3. Write a PR body to a new file outside the repo tree from .github/pull_request_template.md (or the repo's own template): the acceptance lines above under \`## Acceptance\`, the scope output under \`## Route\`, the gates you ran under \`## Checks run\`. Put its path in \`body\`.
4. Unless the tier is docs, with PR_BODY set to that file's text, over the range ${base} HEAD: proven red, flake-check, tamper-gate, dependency-gate, acceptance-trace, docs-gate, and the mutation smoke when .mutation-targets names a changed module. Use the script names under scripts/.
\`green\` is true only when every command exited 0. For each one that did not, add \`<command>: exit <code>: <the line that says why>\` to \`failures\`.`,
  { label: 'check', phase: 'check', schema: CHECK, effort: 'low' },
)
const fix = (what, items) => agent(
  `${CONTEXT}\n\n${what} Fix the cause of each (AGENTS.md P4), run \`sh scripts/stop-gate.sh\`, and commit.\n${items.map((f) => `- ${f}`).join('\n')}\n\n${LIMITS}`,
  { label: 'fix', phase: 'review', schema: RESULT },
)

phase('check')
let checked = await check()
if (!checked) return stop('pr-gates', 'the check agent returned nothing')
if (!checked.green) {
  red.push(...checked.failures)
  const fixed = await fix('These gates are red on the branch.', checked.failures)
  if (!fixed || !fixed.ok) return stop('pr-gates', `gates red and not fixed: ${fixed ? fixed.summary : checked.failures.join('; ')}`)
  checked = await check()
  if (!checked || !checked.green) return stop('pr-gates', `gates still red after one fix: ${checked ? checked.failures.join('; ') : 'the check agent returned nothing'}`)
}
risk = checked.risk
route = checked.route
if (TIERS.indexOf(checked.tier) > TIERS.indexOf(tier)) {
  // The change is bigger than it was called. A docs run has no acceptance
  // lines and no tests, and only the user can supply the lines.
  if (tier === 'docs') return stop('scope', `scope.sh calls this change ${checked.tier}, not docs: it changes code, so it needs acceptance lines. Run build again with them.`)
  log(`build: scope.sh calls this change ${checked.tier}, not ${tier}; going on under ${checked.tier}`)
  tier = checked.tier
}
ran('gates', 'the combined gate command is green')
if (tier === 'docs') skip('pr-gates', 'no code changed')
else ran('pr-gates', 'the range gates are green')

// ---- review ----------------------------------------------------------------
if (tier === 'docs') {
  skip('review', 'no code changed')
} else {
  phase('review')
  const REVIEW = `You did not write this code. Review the diff of \`${base}...HEAD\`. Change no file. Report only findings you verified in the code, each with where it is and what is wrong. Set must_fix only on a finding that has to be fixed before merge.`
  const [standards, spec] = await parallel([
    () => agent(`${REVIEW}\n\nStandards review: judge the diff against AGENTS.md, the contracts in AGENTS.project.md, and the playbooks they list. Skip anything a gate already enforces.`,
      { label: 'review:standards', phase: 'review', schema: FINDINGS }),
    () => agent(`${REVIEW}\n\nSpec review: judge the diff against each acceptance line below. For each line say whether it is implemented, missing, or looks implemented but wrong, quoting the line. Also report behavior the diff adds that no line asked for.\n${lines}`,
      { label: 'review:spec', phase: 'review', schema: FINDINGS }),
  ])
  if (!standards || !spec) return stop('review', 'a reviewer returned nothing, so the change is unreviewed')
  const axis = (name, r) => r.findings.filter((f) => f.must_fix).map((f) => `${name}: ${f.where}: ${f.problem}`)
  const must = [...axis('standards', standards), ...axis('spec', spec)]
  review.standards = standards.findings.length
  review.spec = spec.findings.length
  review.must = must
  if (must.length) {
    const fixed = await fix('A review of the branch found these.', must)
    if (!fixed || !fixed.ok) return stop('review', `review findings not fixed: ${fixed ? fixed.summary : must.join('; ')}`)
    checked = await check()
    if (checked && !checked.green) red.push(...checked.failures)
    if (!checked || !checked.green) return stop('pr-gates', `gates red after the review fix: ${checked ? checked.failures.join('; ') : 'the check agent returned nothing'}`)
    risk = checked.risk
    route = checked.route
    const again = await agent(
      `You did not write this code. These findings were raised on the branch and a fix was committed. Look only at the fix (the last commits on HEAD) and return the findings that are NOT addressed, with must_fix true, plus any new defect the fix itself introduced. Change no file.\n${must.map((f) => `- ${f}`).join('\n')}`,
      { label: 're-review', phase: 'review', schema: FINDINGS },
    )
    const left = again ? again.findings.filter((f) => f.must_fix).map((f) => `${f.where}: ${f.problem}`) : ['the re-review returned nothing']
    if (left.length) return stop('review', `the review failed twice: ${left.join('; ')}`)
    ran('review', `${must.length} finding(s), fixed in one wave and re-reviewed`)
  } else {
    ran('review', 'Standards and Spec: no finding that must be fixed')
  }
}

// ---- land ------------------------------------------------------------------
phase('land')
const merge = risk === 'high'
  ? `This change is high risk, so a person merges it. Add the \`needs-human\` label to the PR (create the label when it is missing) and do not merge.`
  : `This change is low risk. Confirm the repo allows auto-merge (\`gh api repos/{owner}/{repo} --jq .allow_auto_merge\` prints true), then queue auto-merge with \`gh pr merge --auto --squash\`, which waits for the required checks. When auto-merge is off, do not merge; say so.`
const landed = await agent(
  `${CONTEXT}\n\nLand the branch. Change no tracked file.\n1. With no git remote: stop here and return the branch name and the PR body path, ${checked.body}.\n2. Push the current gt/ branch and open a PR against \`${base}\` whose body is the file ${checked.body}. ${a.issue ? `The body starts with \`Refs #${a.issue}\`.` : ''}\n3. ${merge}\nPut the PR reference in \`pr\` and say in \`summary\` what state it is in.`,
  { label: 'land', phase: 'land', schema: LAND, effort: 'low' },
)
if (!landed || !landed.ok) return stop('pr', landed ? landed.summary : 'the land agent returned nothing')
ran('pr', landed.summary)
ran('merge', risk === 'high' ? 'left for a person: needs-human' : 'auto-merge queued, or reported as off')

return { status: 'done', tier, risk, route, steps, red, review, pr: landed.pr || null }
