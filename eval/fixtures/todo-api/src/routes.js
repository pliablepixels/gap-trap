// Request handlers for /todos. Each route is { method, pattern, handler };
// the server picks the first route whose pattern and method match.
import { readJsonBody, sendError, sendJson, sendNoContent } from './http.js';
import { pageParams, paginate, parseBoolParam } from './query.js';
import { validateTodoInput } from './validate.js';

export function createRoutes(store) {
  async function listTodos(req, res, url) {
    const done = parseBoolParam(url.searchParams, 'done');
    const todos = store.list().filter((todo) => done === undefined || todo.done === done);
    sendJson(res, 200, paginate(todos, pageParams(url.searchParams)));
  }

  async function createTodo(req, res) {
    const result = validateTodoInput(await readJsonBody(req));
    if (result.errors) return sendError(res, 400, 'invalid todo', result.errors);
    sendJson(res, 201, store.create(result.value));
  }

  async function getTodo(req, res, url, params) {
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) return sendError(res, 400, 'invalid id');
    const todo = store.get(id);
    if (!todo) return sendError(res, 404, 'todo not found');
    sendJson(res, 200, todo);
  }

  async function updateTodo(req, res, url, params) {
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) return sendError(res, 400, 'invalid id');
    const result = validateTodoInput(await readJsonBody(req), { partial: true });
    if (result.errors) return sendError(res, 400, 'invalid todo', result.errors);
    const todo = store.update(id, result.value);
    if (!todo) return sendError(res, 404, 'todo not found');
    sendJson(res, 200, todo);
  }

  async function deleteTodo(req, res, url, params) {
    const id = Number(params.id);
    if (!Number.isInteger(id) || id <= 0) return sendError(res, 400, 'invalid id');
    if (!store.remove(id)) return sendError(res, 404, 'todo not found');
    sendNoContent(res);
  }

  return [
    { method: 'GET', pattern: /^\/todos$/, handler: listTodos },
    { method: 'POST', pattern: /^\/todos$/, handler: createTodo },
    { method: 'GET', pattern: /^\/todos\/(?<id>[^/]+)$/, handler: getTodo },
    { method: 'PATCH', pattern: /^\/todos\/(?<id>[^/]+)$/, handler: updateTodo },
    { method: 'DELETE', pattern: /^\/todos\/(?<id>[^/]+)$/, handler: deleteTodo },
  ];
}
