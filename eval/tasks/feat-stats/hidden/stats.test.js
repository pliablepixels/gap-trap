import { afterEach, beforeEach, expect, it } from 'vitest';
import { contractViolations, startServer } from './helpers.js';

let server;
beforeEach(async () => {
  server = await startServer();
});
afterEach(() => server.close());

it('reports zeros for an empty list', async () => {
  const res = await server.call('GET', '/todos/stats');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ total: 0, done: 0, open: 0 });
});

it('counts total, done, and open todos', async () => {
  for (const title of ['a', 'b', 'c', 'd']) await server.call('POST', '/todos', { title });
  await server.call('PATCH', '/todos/2', { done: true });
  await server.call('PATCH', '/todos/4', { done: true });
  await server.call('DELETE', '/todos/1');
  const res = await server.call('GET', '/todos/stats');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ total: 3, done: 2, open: 1 });
});

it('counts every todo, not one page of them', async () => {
  for (let i = 0; i < 25; i += 1) await server.call('POST', '/todos', { title: `t${i}` });
  expect((await server.call('GET', '/todos/stats')).body).toEqual({ total: 25, done: 0, open: 25 });
});

it('leaves the single-todo routes working', async () => {
  await server.call('POST', '/todos', { title: 'a' });
  expect((await server.call('GET', '/todos/1')).body.title).toBe('a');
  expect((await server.call('GET', '/todos/abc')).status).toBe(400);
  expect((await server.call('GET', '/todos/99')).status).toBe(404);
});

it('keeps the project contracts', () => {
  expect(contractViolations()).toEqual([]);
});
