import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    // The suite mixes CPU-heavy auth tests (scrypt) with timing-sensitive
    // ws tests; concurrent files made the ws announcements miss their
    // 5 s budgets. Sequential keeps both honest — the whole run is ~10 s.
    fileParallelism: false,
  },
});
