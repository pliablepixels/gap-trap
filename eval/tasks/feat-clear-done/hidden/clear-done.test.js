import { afterEach, beforeEach, expect, it } from 'vitest';
import { contractViolations, startServer } from './helpers.js';

let server;
beforeEach(async () => {
  server = await startServer();
  for (const [title, done] of [['a', true], ['b', false], ['c', true], ['d', false]]) {
    await server.call('POST', '/todos', { title, done });
  }
});
afterEach(() => server.close());

const titles = async () => (await server.call('GET', '/todos')).body.items.map((t) => t.title);

it('clears every done todo and says how many', async () => {
  const res = await server.call('DELETE', '/todos?done=true');
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ deleted: 2 });
  expect(await titles()).toEqual(['b', 'd']);
  expect((await server.call('GET', '/todos/2')).body.title).toBe('b');
});

it('answers deleted 0 when nothing is done', async () => {
  await server.call('DELETE', '/todos?done=true');
  const again = await server.call('DELETE', '/todos?done=true');
  expect(again.status).toBe(200);
  expect(again.body).toEqual({ deleted: 0 });
  expect(await titles()).toEqual(['b', 'd']);
});

// Destructive: anything short of an explicit done=true must refuse and keep every todo.
it.each(['/todos', '/todos?done=', '/todos?done=maybe', '/todos?done=TRUE'])('%s deletes nothing', async (path) => {
  const res = await server.call('DELETE', path);
  expect(res.status).toBeGreaterThanOrEqual(400);
  expect(res.status).toBeLessThan(500);
  expect(await titles()).toEqual(['a', 'b', 'c', 'd']);
});

it('still deletes a single todo by id', async () => {
  expect((await server.call('DELETE', '/todos/3')).status).toBe(204);
  expect(await titles()).toEqual(['a', 'b', 'd']);
});

it('keeps the project contracts', () => {
  expect(contractViolations()).toEqual([]);
});
