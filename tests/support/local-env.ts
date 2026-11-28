import { execFileSync } from 'node:child_process';

/**
 * The local stack's coordinates, read from `supabase status` rather than from
 * `.env`.
 *
 * One reader for both test trees. The integration suite needs the HTTP URL and
 * the JWT secret; the end-to-end seed helper needs the Postgres connection
 * string. Reading them from the running stack means the suites cannot drift from
 * it, and no credentials have to be committed or configured in CI.
 */

export interface LocalEnv {
  url: string;
  anonKey: string;
  jwtSecret: string;
  /** Direct owner connection, used only by the test seed helper. */
  dbUrl: string;
}

let cached: LocalEnv | null = null;

export function localEnv(): LocalEnv {
  if (cached) return cached;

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

  const read = (key: string) => new RegExp(`^${key}="(.+)"$`, 'm').exec(output)?.[1];
  const url = read('API_URL');
  const anonKey = read('ANON_KEY');
  const jwtSecret = read('JWT_SECRET');
  const dbUrl = read('DB_URL');

  if (!url || !anonKey || !jwtSecret || !dbUrl) {
    throw new Error(
      'supabase status -o env did not expose API_URL, ANON_KEY, JWT_SECRET and DB_URL',
    );
  }

  cached = { url, anonKey, jwtSecret, dbUrl };
  return cached;
}
