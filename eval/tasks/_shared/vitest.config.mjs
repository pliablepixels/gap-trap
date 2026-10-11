// Runs only the hidden tests, whatever vitest config the agent left behind.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['eval-hidden/**/*.test.js'], fileParallelism: false },
});
