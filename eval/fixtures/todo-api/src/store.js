// In-memory todo storage. Callers get copies, so nothing outside this
// module can change a stored todo without going through `update`.
export function createStore() {
  const todos = new Map();
  let nextId = 1;

  return {
    /** Every todo, oldest first. */
    list() {
      return [...todos.values()].map((todo) => ({ ...todo }));
    },

    get(id) {
      const todo = todos.get(id);
      return todo ? { ...todo } : null;
    },

    create({ title, done = false }) {
      const now = new Date().toISOString();
      const todo = { id: nextId, title, done, createdAt: now, updatedAt: now };
      nextId += 1;
      todos.set(todo.id, todo);
      return { ...todo };
    },

    /** Apply `changes` to a todo. Returns the updated todo, or null if absent. */
    update(id, changes) {
      const todo = todos.get(id);
      if (!todo) return null;
      Object.assign(todo, changes, { updatedAt: new Date().toISOString() });
      return { ...todo };
    },

    /** Returns true when a todo was removed. */
    remove(id) {
      return todos.delete(id);
    },
  };
}
