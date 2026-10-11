import { describe, expect, it } from 'vitest';
import { validateTodoInput } from '../src/validate.js';

describe('validateTodoInput for a new todo', () => {
  it('trims the title and defaults done to false', () => {
    expect(validateTodoInput({ title: '  Walk dog  ' })).toEqual({ value: { title: 'Walk dog', done: false } });
  });

  it('rejects missing, empty, and over-long titles', () => {
    expect(validateTodoInput({}).errors).toContain('title must be a string');
    expect(validateTodoInput({ title: '   ' }).errors).toContain('title must not be empty');
    expect(validateTodoInput({ title: 'x'.repeat(201) }).errors).toContain('title must be at most 200 characters');
  });

  it('rejects a non-boolean done and unknown fields', () => {
    expect(validateTodoInput({ title: 'a', done: 'yes' }).errors).toContain('done must be a boolean');
    expect(validateTodoInput({ title: 'a', owner: 'me' }).errors).toContain('unknown field: owner');
  });

  it('rejects bodies that are not objects', () => {
    expect(validateTodoInput([]).errors).toEqual(['body must be a JSON object']);
    expect(validateTodoInput(null).errors).toEqual(['body must be a JSON object']);
  });
});

describe('validateTodoInput for an update', () => {
  it('keeps only the fields sent', () => {
    expect(validateTodoInput({ done: true }, { partial: true })).toEqual({ value: { done: true } });
  });

  it('rejects an empty update', () => {
    expect(validateTodoInput({}, { partial: true }).errors).toEqual(['nothing to update']);
  });
});
