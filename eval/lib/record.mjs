// Print one JSON line describing a finished run. run.sh passes the
// numbers through the environment and points LOGS at the run's log folder.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const env = process.env;
const readJson = (name) => {
  try {
    return JSON.parse(readFileSync(path.join(env.LOGS, name), 'utf8'));
  } catch {
    return null;
  }
};

// --output-format json prints one result object; with --verbose it prints
// the whole message list, whose last `result` entry carries the totals.
let agent = readJson('claude.json');
if (Array.isArray(agent)) agent = agent.findLast((m) => m.type === 'result') ?? null;
const usage = agent?.usage ?? {};
const hidden = readJson('hidden.json');
const hiddenTotal = hidden?.numTotalTests ?? 0;
const hiddenPassed = hidden?.numPassedTests ?? 0;

console.log(
  JSON.stringify({
    run_id: env.RUN_ID,
    finished_at: new Date().toISOString(),
    arm: env.ARM,
    task: env.TASK,
    trial: Number(env.TRIAL),
    model: env.EVAL_MODEL || null,
    hidden_pass: env.HIDDEN_EXIT === '0' && hiddenTotal > 0 && hiddenPassed === hiddenTotal,
    hidden_passed: hiddenPassed,
    hidden_total: hiddenTotal,
    own_suite_pass: env.OWN_EXIT === '0',
    wall_s: Number(env.WALL_S),
    agent_exit: Number(env.AGENT_EXIT),
    agent_error: agent ? Boolean(agent.is_error) : true,
    num_turns: agent?.num_turns ?? null,
    cost_usd: agent?.total_cost_usd ?? null,
    input_tokens: usage.input_tokens ?? null,
    output_tokens: usage.output_tokens ?? null,
    cache_read_tokens: usage.cache_read_input_tokens ?? null,
    cache_creation_tokens: usage.cache_creation_input_tokens ?? null,
    logs: path.relative(process.cwd(), env.LOGS),
  }),
);
