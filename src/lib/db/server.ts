import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import { readSupabaseEnv } from './env';
import type { Database } from './types';

/**
 * Server client, bound to the request's cookies so `auth.uid()` resolves to the
 * signed-in user inside the SECURITY DEFINER functions.
 *
 * `setAll` is wrapped in try/catch because a server component may not write
 * cookies: Supabase's documented pattern is that the write is silently skipped
 * there and handled by the middleware instead. Swallowing the error is correct —
 * failing the render would be worse than a token refreshed on the next request.
 */
export async function createServerSupabase() {
  const cookieStore = await cookies();
  const { url, anonKey } = readSupabaseEnv();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a server component during render; the middleware refreshes.
        }
      },
    },
  });
}
