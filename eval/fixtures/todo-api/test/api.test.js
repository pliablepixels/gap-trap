import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { request, startServer } from './helpers.js';

let server;
beforeEach(async () => {
  server = await startServer();
});
afterEach(() => server.close());

const call = (method, path, body) => request(server.base, method, path, body);

describe('todos API', () => {
  it('creates a todo and reads it back', async () => {
    const created = await call('POST', '/todos', { title: '  Buy milk ' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ id: 1, title: 'Buy milk', done: false });

    const fetched = await call('GET', `/todos/${created.body.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.title).toBe('Buy milk');
  });

  it('lists todos with paging totals', async () => {
    await call('POST', '/todos', { title: 'a' });
    await call('POST', '/todos', { title: 'b', done: true });
    const list = await call('GET', '/todos');
    expect(list.status).toBe(200);
    expect(list.body.items.map((t) => t.title)).toEqual(['a', 'b']);
    expect(list.body).toMatchObject({ page: 1, pageSize: 10, total: 2 });
  });

  it('filters by done', async () => {
    await call('POST', '/todos', { title: 'a' });
    await call('POST', '/todos', { title: 'b', done: true });
    const done = await call('GET', '/todos?done=true');
    expect(done.body.items.map((t) => t.title)).toEqual(['b']);
    expect((await call('GET', '/todos?done=maybe')).status).toBe(400);
  });

  it('rejects bad page parameters', async () => {
    expect((await call('GET', '/todos?page=0')).status).toBe(400);
    expect((await call('GET', '/todos?pageSize=1000')).status).toBe(400);
    expect((await call('GET', '/todos?page=two')).status).toBe(400);
  });

  it('marks a todo done', async () => {
    const { body } = await call('POST', '/todos', { title: 'a' });
    const updated = await call('PATCH', `/todos/${body.id}`, { done: true });
    expect(updated.status).toBe(200);
    expect(updated.body.done).toBe(true);
  });

  it('deletes a todo', async () => {
    const { body } = await call('POST', '/todos', { title: 'a' });
    expect((await call('DELETE', `/todos/${body.id}`)).status).toBe(204);
    expect((await call('GET', `/todos/${body.id}`)).status).toBe(404);
  });

  it('answers 400 for a bad id and 404 for a missing one', async () => {
    expect((await call('GET', '/todos/abc')).body).toEqual({ error: 'invalid id' });
    expect((await call('GET', '/todos/42')).status).toBe(404);
  });

  it('rejects an invalid body', async () => {
    const bad = await call('POST', '/todos', { title: '' });
    expect(bad.status).toBe(400);
    expect(bad.body.details).toContain('title must not be empty');
    expect((await call('POST', '/todos', '{not json')).status).toBe(400);
  });

  it('answers 404 for unknown paths and 405 for wrong methods', async () => {
    expect((await call('GET', '/nope')).status).toBe(404);
    expect((await call('PUT', '/todos')).status).toBe(405);
  });
});
