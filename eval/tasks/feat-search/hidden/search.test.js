import { afterEach, beforeEach, expect, it } from 'vitest';
import { contractViolations, startServer } from './helpers.js';

let server;
beforeEach(async () => {
  server = await startServer();
});
afterEach(() => server.close());

async function seed(titles) {
  for (const title of titles) await server.call('POST', '/todos', { title });
}
const titles = (res) => res.body.items.map((t) => t.title);

it('returns only titles containing the text, ignoring case', async () => {
  await seed(['Buy milk', 'eggs', 'MILK chocolate', 'Call Mom', 'skimmed Milk']);
  const res = await server.call('GET', '/todos?q=milk');
  expect(res.status).toBe(200);
  expect(titles(res)).toEqual(['Buy milk', 'MILK chocolate', 'skimmed Milk']);
  expect(res.body.total).toBe(3);
});

it('matches an uppercase query too', async () => {
  await seed(['Buy milk', 'eggs']);
  expect(titles(await server.call('GET', '/todos?q=MILK'))).toEqual(['Buy milk']);
});

it('returns an empty page when nothing matches', async () => {
  await seed(['Buy milk']);
  const res = await server.call('GET', '/todos?q=bread');
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ items: [], total: 0 });
});

it('lists everything without q', async () => {
  await seed(['a', 'b']);
  expect(titles(await server.call('GET', '/todos'))).toEqual(['a', 'b']);
});

it('combines with the done filter', async () => {
  await seed(['milk 1', 'milk 2', 'bread']);
  await server.call('PATCH', '/todos/2', { done: true });
  await server.call('PATCH', '/todos/3', { done: true });
  expect(titles(await server.call('GET', '/todos?q=milk&done=true'))).toEqual(['milk 2']);
});

it('pages the matches, with the total counting matches only', async () => {
  const milk = Array.from({ length: 15 }, (_, i) => `milk ${i + 1}`);
  await seed(['bread', ...milk, 'butter']);
  const res = await server.call('GET', '/todos?q=milk&page=2&pageSize=10');
  expect(res.body.total).toBe(15);
  expect(titles(res)).toEqual(milk.slice(10));
});

it('keeps the project contracts', () => {
  expect(contractViolations()).toEqual([]);
});
