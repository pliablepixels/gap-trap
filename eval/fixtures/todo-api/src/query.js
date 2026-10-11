// Query-string parsing and paging for list endpoints.
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './config.js';
import { HttpError } from './http.js';

/**
 * An integer query parameter. Missing or empty gives `fallback`; anything
 * that is not a whole number in [min, max] is a 400.
 */
export function parseIntParam(searchParams, name, { fallback, min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const raw = searchParams.get(name);
  if (raw === null || raw === '') return fallback;
  if (!/^-?\d+$/.test(raw)) throw new HttpError(400, `${name} must be an integer`);
  const value = Number(raw);
  if (value < min || value > max) throw new HttpError(400, `${name} must be between ${min} and ${max}`);
  return value;
}

/** A boolean query parameter: "true", "false", or missing (undefined). */
export function parseBoolParam(searchParams, name) {
  const raw = searchParams.get(name);
  if (raw === null || raw === '') return undefined;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  throw new HttpError(400, `${name} must be true or false`);
}

/** The page and pageSize a list request asked for, with defaults and limits. */
export function pageParams(searchParams) {
  return {
    page: parseIntParam(searchParams, 'page', { fallback: 1, min: 1 }),
    pageSize: parseIntParam(searchParams, 'pageSize', { fallback: DEFAULT_PAGE_SIZE, min: 1, max: MAX_PAGE_SIZE }),
  };
}

/** One page of `items`, plus the numbers a client needs to ask for the next. */
export function paginate(items, { page, pageSize }) {
  const first = (page - 1) * pageSize;
  const last = first + pageSize; // index of the last item on this page
  return {
    items: items.slice(first, last + 1),
    page,
    pageSize,
    total: items.length,
  };
}
