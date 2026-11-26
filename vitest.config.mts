import path from 'node:path';

import { defineConfig } from 'vitest/config';

/**
 * Unit tests only: pure functions, no network, no database. This is what runs on
 * every push in the `quality` job, so it must stay fast.
 */
export default defineConfig({
  resolve: {
    // Mirrors the `@/*` path alias in tsconfig.json. Kept separate rather than
    // using a plugin: one alias, one line, no extra dependency.
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
    },
  },
  test: {
    name: 'unit',
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    passWithNoTests: true,
  },
});
