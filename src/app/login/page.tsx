import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/lib/auth';
import { AUTH } from '@/lib/i18n/strings';

import { LoginForm } from './login-form';

export const metadata = { title: AUTH.title };

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) redirect('/theses');

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-5 py-16">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{AUTH.title}</h1>
        <p className="text-sm text-text-muted">{AUTH.body}</p>
      </header>

      <LoginForm />
    </main>
  );
}
