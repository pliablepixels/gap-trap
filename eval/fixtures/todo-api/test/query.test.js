import { describe, expect, it } from 'vitest';
import { HttpError } from '../src/http.js';
import { paginate, parseBoolParam, parseIntParam } from '../src/query.js';

const params = (query) => new URLSearchParams(query);

describe('parseIntParam', () => {
  it('returns the fallback when the parameter is missing or empty', () => {
    expect(parseIntParam(params(''), 'page', { fallback: 1 })).toBe(1);
    expect(parseIntParam(params('page='), 'page', { fallback: 1 })).toBe(1);
  });

  it('parses whole numbers inside the range', () => {
    expect(parseIntParam(params('page=3'), 'page', { min: 1, max: 5 })).toBe(3);
  });

  it('throws a 400 for non-integers and values out of range', () => {
    expect(() => parseIntParam(params('page=1.5'), 'page')).toThrow(HttpError);
    expect(() => parseIntParam(params('page=9'), 'page', { max: 5 })).toThrow('page must be between 0 and 5');
  });
});

describe('parseBoolParam', () => {
  it('reads true, false, and missing', () => {
    expect(parseBoolParam(params('done=true'), 'done')).toBe(true);
    expect(parseBoolParam(params('done=false'), 'done')).toBe(false);
    expect(parseBoolParam(params(''), 'done')).toBeUndefined();
  });
});

describe('paginate', () => {
  it('reports the totals with the page', () => {
    expect(paginate(['a', 'b', 'c'], { page: 1, pageSize: 10 })).toEqual({ items: ['a', 'b', 'c'], page: 1, pageSize: 10, total: 3 });
  });

  it('returns an empty page past the end', () => {
    expect(paginate(['a'], { page: 3, pageSize: 10 }).items).toEqual([]);
  });
});
