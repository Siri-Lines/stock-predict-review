import type { User } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';

import { createServerSupabase } from '@/lib/db/server';

/**
 * Server-side session access.
 *
 * `getUser()` rather than `getSession()`: getUser verifies the JWT with the auth
 * server on every call, so a tampered cookie cannot pass. getSession trusts the
 * cookie blindly and is only safe for optimistic UI.
 */
export async function getCurrentUser(): Promise<User | null> {
  const db = await createServerSupabase();
  const { data, error } = await db.auth.getUser();
  if (error) return null;
  return data.user;
}

/**
 * For routes that cannot render without a user.
 *
 * Redirecting rather than throwing: an unauthenticated visitor is an expected
 * state, not an error, and it should land on the sign-in form with the browser
 * history intact.
 */
export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return user;
}
