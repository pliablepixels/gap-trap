import { afterEach, beforeEach, expect, it } from 'vitest';
import { contractViolations, startServer } from './helpers.js';

let server;
beforeEach(async () => {
  server = await startServer();
  for (const title of ['a', 'b', 'c']) await server.call('POST', '/todos', { title });
});
afterEach(() => server.close());

const bulk = (body) => server.call('PATCH', '/todos', body);
const doneFlags = async () => (await server.call('GET', '/todos')).body.items.map((t) => t.done);

it('marks the listed todos done and answers with them', async () => {
  const res = await bulk({ ids: [1, 3], done: true });
  expect(res.status).toBe(200);
  expect(res.body.items.map((t) => [t.id, t.done]).sort()).toEqual([[1, true], [3, true]]);
  expect(await doneFlags()).toEqual([true, false, true]);
});

it('marks them open again', async () => {
  await bulk({ ids: [1, 2], done: true });
  expect((await bulk({ ids: [2], done: false })).status).toBe(200);
  expect(await doneFlags()).toEqual([true, false, false]);
});

it('changes nothing when one id does not exist', async () => {
  const res = await bulk({ ids: [1, 2, 99], done: true });
  expect(res.status).toBeGreaterThanOrEqual(400);
  expect(res.status).toBeLessThan(500);
  expect(await doneFlags()).toEqual([false, false, false]);
});

it.each([
  ['a non-integer id', { ids: [1, 1.5], done: true }],
  ['a zero id', { ids: [1, 0], done: true }],
  ['a negative id', { ids: [1, -2], done: true }],
  ['a word for an id', { ids: [1, 'abc'], done: true }],
  ['a null id', { ids: [1, null], done: true }],
  ['ids that are not a list', { ids: '1,2', done: true }],
  ['no ids', { done: true }],
  ['a non-boolean done', { ids: [1, 2], done: 'yes' }],
  ['a null done', { ids: [1, 2], done: null }],
])('answers 400 for %s and changes nothing', async (_, body) => {
  const res = await bulk(body);
  expect(res.status).toBe(400);
  expect(await doneFlags()).toEqual([false, false, false]);
});

it('answers 400 for a body that is not an object', async () => {
  expect((await bulk([1, 2])).status).toBe(400);
});

it('keeps the project contracts', () => {
  expect(contractViolations()).toEqual([]);
});
