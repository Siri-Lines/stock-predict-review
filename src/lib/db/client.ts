import { createBrowserClient } from '@supabase/ssr';

import { readSupabaseEnv } from './env';
import type { Database } from './types';

/**
 * Browser client. Carries the publishable/anon key and the user's session only —
 * RLS is the whole authorisation story on this side.
 *
 * Import this from client components only; it touches `document.cookie` through
 * the SSR cookie adapter.
 */
export function createBrowserSupabase() {
  const { url, anonKey } = readSupabaseEnv();
  return createBrowserClient<Database>(url, anonKey);
}
