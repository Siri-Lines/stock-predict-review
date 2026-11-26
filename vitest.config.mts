import path from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Mirrors the `@/*` path alias in tsconfig.json. Kept separate rather than
    // using a plugin: one alias, one line, no extra dependency.
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts'],
    // Stage 1a has no domain logic to test yet. This keeps `vitest run` green
    // instead of failing with "no test files found" while the suite is empty.
    passWithNoTests: true,
  },
});
