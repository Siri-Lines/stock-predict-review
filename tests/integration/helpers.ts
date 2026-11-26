import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect } from 'vitest';

import type { Result } from '@/lib/db/errors';
import type { Database } from '@/lib/db/types';

/**
 * Integration helpers. Nothing here mocks the database: these tests talk to the
 * real local stack over HTTP through PostgREST, with a real JWT, so RLS and the
 * SECURITY DEFINER functions behave exactly as they do in production.
 *
 * Credentials are read from `supabase status` rather than from `.env`, so the
 * suite cannot drift from the running stack and needs no secrets in CI.
 */

interface LocalEnv {
  url: string;
  anonKey: string;
  jwtSecret: string;
}

let cachedEnv: LocalEnv | null = null;

export function localEnv(): LocalEnv {
  if (cachedEnv) return cachedEnv;

  let output: string;
  try {
    output = execFileSync('npx', ['supabase', 'status', '-o', 'env'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      shell: process.platform === 'win32',
    });
  } catch {
    throw new Error(
      'Could not read `supabase status`. Is the local stack running? `npx supabase start`.',
    );
  }

  const url = /^API_URL="(.+)"$/m.exec(output)?.[1];
  const anonKey = /^ANON_KEY="(.+)"$/m.exec(output)?.[1];
  const jwtSecret = /^JWT_SECRET="(.+)"$/m.exec(output)?.[1];

  if (!url || !anonKey || !jwtSecret) {
    throw new Error('supabase status -o env did not expose API_URL, ANON_KEY and JWT_SECRET');
  }

  cachedEnv = { url, anonKey, jwtSecret };
  return cachedEnv;
}

export type TestClient = SupabaseClient<Database>;

/** A client with no session — used to prove 28000. */
export function createAnonClient(): TestClient {
  const { url, anonKey } = localEnv();
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface TestUser {
  db: TestClient;
  email: string;
  userId: string;
}

let userCounter = 0;

/**
 * Signs a fresh user up and returns a client that is already authenticated.
 *
 * A new user per test file keeps runs independent: RLS means one run can never
 * see another's rows, so there is nothing to clean up and nothing to reset
 * between runs.
 */
export async function createUser(label: string): Promise<TestUser> {
  const db = createAnonClient();
  const email = `it-${label}-${Date.now()}-${userCounter++}-${randomUUID().slice(0, 8)}@example.test`;
  const password = 'password123';

  const { data, error } = await db.auth.signUp({ email, password });
  if (error) throw new Error(`signUp failed: ${error.message}`);
  if (!data.session || !data.user) {
    throw new Error(
      'signUp returned no session. Local email confirmation must stay disabled ' +
        '(supabase/config.jsonc → auth.email.enable_confirmations = false).',
    );
  }

  return { db, email, userId: data.user.id };
}

/** A thesis submitted `daysAhead` from now, minimal but valid. */
export function thesisInput(overrides: Record<string, unknown> = {}) {
  return {
    assetSymbol: 'ETH',
    market: 'CRYPTO' as const,
    claim: 'ETH closes above 4000 USD at the resolve date',
    probability: 60,
    resolveAt: new Date(Date.now() + 30 * 86_400_000),
    thesisText: 'integration test thesis',
    ...overrides,
  };
}

/** Narrows a Result to its success branch or fails the test with the error. */
export function expectOk<T>(result: Result<T>): T {
  if (!result.ok) {
    expect.fail(
      `expected ok, got ${result.error.code} (${result.error.sqlstate ?? 'no sqlstate'}): ${result.error.message}`,
    );
  }
  return result.data;
}

/** Narrows a Result to its failure branch and returns the error. */
export function expectErr<T>(result: Result<T>) {
  if (result.ok) expect.fail('expected a failure, got ok');
  return result.error;
}

export const randomId = () => randomUUID();

function base64url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * A client that is *authenticated but anonymous*: a correctly signed JWT whose
 * payload carries `role: authenticated` and no `sub`.
 *
 * This is the only way to reach SQLSTATE 28000 over the public API. A request
 * with no token at all runs as `anon`, which the migration revokes EXECUTE from,
 * so it fails earlier with 42501 — a different code entirely. Minting the token
 * locally against the stack's own JWT secret keeps the test honest: PostgREST
 * accepts the signature, the function runs, and `auth.uid()` is null.
 */
export function createSublessAuthenticatedClient(): TestClient {
  const { url, anonKey, jwtSecret } = localEnv();

  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64url(
    JSON.stringify({
      iss: 'supabase-demo',
      role: 'authenticated',
      iat: now,
      exp: now + 3600,
      // no `sub` — deliberate
    }),
  );
  const signature = base64url(
    createHmac('sha256', jwtSecret).update(`${header}.${payload}`).digest(),
  );

  return createClient<Database>(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${header}.${payload}.${signature}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
