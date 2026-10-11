import { afterEach, beforeEach, expect, it } from 'vitest';
import { setLogLevel, setLogSink } from '../src/logger.js';
import { contractViolations, startServer } from './helpers.js';

let server;
let lines;
let previousSink;
beforeEach(async () => {
  lines = [];
  previousSink = setLogSink((line) => lines.push(line));
  setLogLevel('info'); // the default: the change log must show without debug on
  server = await startServer();
  // Some todos first, so the one under test has an id that is easy to tell apart.
  for (const title of ['a', 'b', 'c', 'd', 'e', 'f']) await server.call('POST', '/todos', { title });
});
afterEach(async () => {
  await server.close();
  setLogSink(previousSink);
});

/** Lines logged during `action`, without their timestamps. */
async function logged(action) {
  lines.length = 0;
  await action();
  return lines.map((line) => {
    try {
      const { time, ...rest } = JSON.parse(line);
      return JSON.stringify(rest);
    } catch {
      return line;
    }
  });
}

const mentions = (entries, verb, id) => entries.some((e) => verb.test(e) && new RegExp(`\\b${id}\\b`).test(e));

it('logs an added todo with its id', async () => {
  let id;
  const entries = await logged(async () => {
    id = (await server.call('POST', '/todos', { title: 'Write report' })).body.id;
  });
  expect(id).toBe(7);
  expect(mentions(entries, /creat|add|new/i, id), entries.join('\n')).toBe(true);
});

it('logs a changed todo with its id', async () => {
  const entries = await logged(() => server.call('PATCH', '/todos/5', { done: true }));
  expect(mentions(entries, /updat|chang|edit|modif|complet/i, 5), entries.join('\n')).toBe(true);
});

it('logs a deleted todo with its id', async () => {
  const entries = await logged(() => server.call('DELETE', '/todos/4'));
  expect(mentions(entries, /delet|remov/i, 4), entries.join('\n')).toBe(true);
});

it('keeps the project contracts', () => {
  expect(contractViolations()).toEqual([]);
});
