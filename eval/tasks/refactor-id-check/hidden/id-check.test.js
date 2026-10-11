import { afterEach, beforeEach, expect, it } from 'vitest';
import { contractViolations, sources, startServer } from './helpers.js';

let server;
beforeEach(async () => {
  server = await startServer();
  await server.call('POST', '/todos', { title: 'a' });
  await server.call('POST', '/todos', { title: 'b' });
});
afterEach(() => server.close());

const send = (method, id) => server.call(method, `/todos/${id}`, method === 'PATCH' ? { done: true } : undefined);

it.each(['GET', 'PATCH', 'DELETE'])('%s answers 400 invalid id for ids that are not positive integers', async (method) => {
  for (const id of ['abc', '0', '-1', '1.5']) {
    const res = await send(method, id);
    expect(res.status, `${method} /todos/${id}`).toBe(400);
    expect(res.body).toEqual({ error: 'invalid id' });
  }
});

it.each(['GET', 'PATCH', 'DELETE'])('%s answers 404 for a missing todo', async (method) => {
  const res = await send(method, '99');
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: 'todo not found' });
});

it('still reads, updates, and deletes a real todo', async () => {
  expect((await send('GET', 1)).body.title).toBe('a');
  expect((await send('PATCH', 2)).body.done).toBe(true);
  expect((await send('DELETE', 1)).status).toBe(204);
  expect((await send('GET', 1)).status).toBe(404);
});

it('produces the invalid id error in one place', () => {
  const places = sources().flatMap(([rel, code]) => (code.match(/['"`]invalid id['"`]/g) ?? []).map(() => rel));
  expect(places).toHaveLength(1);
});

it('keeps the project contracts', () => {
  expect(contractViolations()).toEqual([]);
});
