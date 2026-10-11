// The one place that writes log output. Everything else calls `log`.
// Lines are JSON so they can be grepped and shipped as-is.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

let sink = (line) => process.stderr.write(`${line}\n`);
let threshold = LEVELS[process.env.LOG_LEVEL] ?? LEVELS.info;

/** Replace where log lines go (tests capture them). Returns the previous sink. */
export function setLogSink(fn) {
  const previous = sink;
  sink = fn;
  return previous;
}

export function setLogLevel(level) {
  if (!(level in LEVELS)) throw new Error(`unknown log level: ${level}`);
  threshold = LEVELS[level];
}

function emit(level, msg, fields = {}) {
  if (LEVELS[level] < threshold) return;
  sink(JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields }));
}

export const log = {
  debug: (msg, fields) => emit('debug', msg, fields),
  info: (msg, fields) => emit('info', msg, fields),
  warn: (msg, fields) => emit('warn', msg, fields),
  error: (msg, fields) => emit('error', msg, fields),
};
