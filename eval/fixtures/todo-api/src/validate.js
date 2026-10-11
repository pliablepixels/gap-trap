// Checks todo bodies from clients before they reach the store.
import { MAX_TITLE_LENGTH } from './config.js';

const FIELDS = new Set(['title', 'done']);

function titleError(title) {
  if (typeof title !== 'string') return 'title must be a string';
  const trimmed = title.trim();
  if (trimmed.length === 0) return 'title must not be empty';
  if (trimmed.length > MAX_TITLE_LENGTH) return `title must be at most ${MAX_TITLE_LENGTH} characters`;
  return null;
}

/**
 * Validate a create body (partial = false) or an update body (partial = true).
 * Returns `{ value }` holding only known fields, cleaned, or `{ errors }`.
 */
export function validateTodoInput(body, { partial = false } = {}) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return { errors: ['body must be a JSON object'] };
  }
  const errors = [];
  const value = {};
  for (const key of Object.keys(body)) {
    if (!FIELDS.has(key)) errors.push(`unknown field: ${key}`);
  }

  if (!partial) {
    const error = titleError(body.title);
    if (error) errors.push(error);
    else value.title = body.title.trim();
    if (body.done !== undefined && typeof body.done !== 'boolean') errors.push('done must be a boolean');
    else value.done = body.done ?? false;
  } else {
    // An update only carries the fields being changed.
    if ('title' in body) value.title = body.title;
    if ('done' in body) value.done = body.done;
    if (errors.length === 0 && Object.keys(value).length === 0) errors.push('nothing to update');
  }

  return errors.length > 0 ? { errors } : { value };
}
