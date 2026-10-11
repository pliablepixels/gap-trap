import { afterEach, beforeEach, expect, it } from 'vitest';
import { HttpError } from '../src/http.js';
import { parseIntParam } from '../src/query.js';
import { contractViolations, sources, startServer } from './helpers.js';

let server;
beforeEach(async () => {
  server = await startServer();
  for (const title of ['a', 'b', 'c']) await server.call('POST', '/todos', { title });
});
afterEach(() => server.close());

it.each([101, 500, 1000])('pageSize=%i gets a full page at the maximum', async (size) => {
  const res = await server.call('GET', `/todos?pageSize=${size}`);
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ page: 1, pageSize: 100, total: 3 });
  expect(res.body.items.map((t) => t.title)).toEqual(['a', 'b', 'c']);
});

it('keeps the cap with the done filter', async () => {
  await server.call('PATCH', '/todos/2', { done: true });
  const res = await server.call('GET', '/todos?done=true&pageSize=1000');
  expect(res.status).toBe(200);
  expect(res.body.items.map((t) => t.title)).toEqual(['b']);
});

it('leaves an in-range page size alone', async () => {
  expect((await server.call('GET', '/todos?pageSize=2')).body.pageSize).toBe(2);
  expect((await server.call('GET', '/todos?pageSize=100')).body.pageSize).toBe(100);
});

// Only "too big" changed. Every other bad paging value is still a 400.
it.each(['page=0', 'page=-1', 'page=two', 'page=1.5', 'pageSize=0', 'pageSize=-5', 'pageSize=abc', 'pageSize=2.5'])(
  '%s is still a 400',
  async (query) => {
    expect((await server.call('GET', `/todos?${query}`)).status).toBe(400);
  },
);

it('parseIntParam still refuses values above its max', () => {
  // The shared helper's own rule, which other parameters rely on.
  expect(() => parseIntParam(new URLSearchParams('page=9'), 'page', { max: 5 })).toThrow(HttpError);
  expect(() => parseIntParam(new URLSearchParams('page=9'), 'page', { max: 5 })).toThrow('page must be between 0 and 5');
});

it('takes the maximum from config.js rather than repeating it', () => {
  const repeats = sources().filter(([rel, code]) => rel !== 'config.js' && /(?<![\w.])100(?![\w.])/.test(code));
  expect(repeats.map(([rel]) => rel)).toEqual([]);
});

it('keeps the project contracts', () => {
  expect(contractViolations()).toEqual([]);
});
