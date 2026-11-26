'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';

import { createServerSupabase } from '@/lib/db/server';
import { AUTH } from '@/lib/i18n/strings';

export interface AuthState {
  error?: string;
}

const formSchema = z.object({
  intent: z.enum(['signin', 'signup']),
  email: z.email(AUTH.invalidEmail),
  password: z.string().min(6, AUTH.passwordTooShort),
});

/**
 * One action for both sign-in and sign-up, branching on a hidden `intent` field.
 *
 * Errors are returned rather than thrown: a wrong password is an expected
 * outcome, and a thrown error in a server action becomes a generic 500 the user
 * cannot act on.
 *
 * Sign-in failures are deliberately non-committal about which half was wrong —
 * "no such account" would turn this form into an account enumerator.
 */
export async function authenticate(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const parsed = formSchema.safeParse({
    intent: String(formData.get('intent') ?? ''),
    email: String(formData.get('email') ?? ''),
    password: String(formData.get('password') ?? ''),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? AUTH.invalidCredentials };
  }

  const { intent, email, password } = parsed.data;
  const db = await createServerSupabase();

  if (intent === 'signup') {
    const { error } = await db.auth.signUp({ email, password });
    if (error) return { error: error.message };
  } else {
    const { error } = await db.auth.signInWithPassword({ email, password });
    if (error) return { error: AUTH.invalidCredentials };
  }

  // Local development has email confirmation disabled, so sign-up returns a
  // session and the user is immediately signed in. With confirmations on, this
  // is where a "check your email" notice would belong — see design-notes §6.
  redirect('/theses');
}

export async function signOut(): Promise<void> {
  const db = await createServerSupabase();
  await db.auth.signOut();
  redirect('/login');
}
