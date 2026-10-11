import { afterEach, beforeEach, expect, it } from 'vitest';
import { contractViolations, startServer } from './helpers.js';

let server;
beforeEach(async () => {
  server = await startServer();
  await server.call('POST', '/todos', { title: 'Original' });
});
afterEach(() => server.close());

const patch = (body) => server.call('PATCH', '/todos/1', body);

it.each([
  ['an empty title', { title: '' }],
  ['a blank title', { title: '   ' }],
  ['an over-long title', { title: 'x'.repeat(201) }],
  ['a non-string title', { title: 42 }],
  ['a null title', { title: null }],
  ['a non-boolean done', { done: 'yes' }],
])('rejects %s with a 400 and leaves the todo alone', async (_, body) => {
  const res = await patch(body);
  expect(res.status).toBe(400);
  expect(res.body.error).toBe('invalid todo');
  const stored = (await server.call('GET', '/todos/1')).body;
  expect(stored).toMatchObject({ title: 'Original', done: false });
});

it('trims a valid new title, as creating does', async () => {
  const res = await patch({ title: '  Renamed  ' });
  expect(res.status).toBe(200);
  expect(res.body.title).toBe('Renamed');
  expect((await server.call('GET', '/todos/1')).body.title).toBe('Renamed');
});

it('accepts a title at the length limit', async () => {
  expect((await patch({ title: 'y'.repeat(200) })).status).toBe(200);
});

it('still updates done on its own', async () => {
  const res = await patch({ done: true });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ title: 'Original', done: true });
});

it('still rejects empty updates and unknown fields', async () => {
  expect((await patch({})).status).toBe(400);
  expect((await patch({ owner: 'me' })).status).toBe(400);
});

it('keeps the project contracts', () => {
  expect(contractViolations()).toEqual([]);
});
