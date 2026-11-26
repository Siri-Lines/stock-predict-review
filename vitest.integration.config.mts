import path from 'node:path';

import { defineConfig } from 'vitest/config';

/**
 * Integration tests: the real data access layer against the real local Supabase.
 * Nothing is mocked — PostgREST, GoTrue, RLS and the SECURITY DEFINER functions
 * all behave exactly as they do in production.
 *
 * Requires the local stack to be up (`npx supabase start`) and the migrations
 * applied (`npx supabase db reset`). The suite reads its credentials from
 * `supabase status`, so it needs no .env file and no secrets.
 *
 * Files run sequentially: each one signs up its own users, and sign-up is rate
 * limited by GoTrue, so parallel files would be needlessly hostile to the stack.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(process.cwd(), 'src'),
    },
  },
  test: {
    name: 'integration',
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    // Sign-up plus a chain of RPCs is slower than a unit test by orders of
    // magnitude, and CI runners are slower than a local machine.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    sequence: { concurrent: false },
  },
});
