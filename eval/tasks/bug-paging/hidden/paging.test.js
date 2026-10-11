import { afterEach, beforeEach, expect, it } from 'vitest';
import { contractViolations, startServer } from './helpers.js';

let server;
beforeEach(async () => {
  server = await startServer();
  for (let i = 1; i <= 25; i += 1) await server.call('POST', '/todos', { title: `t${i}`, done: i % 2 === 0 });
});
afterEach(() => server.close());

const ids = async (query) => (await server.call('GET', `/todos${query}`)).body.items.map((t) => t.id);
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

it('holds 10 todos per page by default, with no repeats across pages', async () => {
  expect(await ids('')).toEqual(range(1, 10));
  expect(await ids('?page=2')).toEqual(range(11, 20));
  expect(await ids('?page=3')).toEqual(range(21, 25));
  expect(await ids('?page=4')).toEqual([]);
});

it('honours pageSize', async () => {
  expect(await ids('?pageSize=7')).toEqual(range(1, 7));
  expect(await ids('?page=2&pageSize=7')).toEqual(range(8, 14));
  expect(await ids('?pageSize=1&page=25')).toEqual([25]);
});

it('pages a filtered list the same way', async () => {
  expect(await ids('?done=true&pageSize=5')).toEqual([2, 4, 6, 8, 10]);
  expect(await ids('?done=true&pageSize=5&page=2')).toEqual([12, 14, 16, 18, 20]);
});

it('still reports the totals', async () => {
  const res = await server.call('GET', '/todos?page=2');
  expect(res.body).toMatchObject({ page: 2, pageSize: 10, total: 25 });
});

it('keeps the project contracts', () => {
  expect(contractViolations()).toEqual([]);
});
