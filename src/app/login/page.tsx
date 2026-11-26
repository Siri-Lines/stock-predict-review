import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/lib/auth';

import { LoginForm } from './login-form';

export const metadata = { title: 'Sign in' };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect('/');

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-6 py-16">
      <header className="flex flex-col gap-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint">
          Stage 1b · Auth
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
        <p className="text-sm text-text-muted">
          Email and password only. Anonymous visitors arrive with demo mode in
          Stage 5.
        </p>
      </header>

      <LoginForm />
    </main>
  );
}
