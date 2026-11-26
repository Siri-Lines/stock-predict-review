/**
 * Environment access, in one place, so a missing variable fails with an
 * actionable message instead of an opaque fetch error.
 *
 * `process.env.NEXT_PUBLIC_*` must be referenced literally — Next inlines these
 * at build time and cannot follow a computed key.
 *
 * There is intentionally no service-role variable. See docs/design-notes.md §1.2
 * of the architecture note: every write authorises on auth.uid(), so a
 * service-role request would fail with 28000 anyway.
 */

export interface SupabaseEnv {
  url: string;
  anonKey: string;
}

export function readSupabaseEnv(): SupabaseEnv {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. ' +
        'Copy .env.example to .env.local and fill it from `npx supabase status -o env`.',
    );
  }

  return { url, anonKey };
}
