'use client';

import { useActionState } from 'react';

import { SubmitButton } from '@/components/domain/submit-button';
import { AUTH } from '@/lib/i18n/strings';

import { authenticate, type AuthState } from './actions';

const initialState: AuthState = {};

const inputClass =
  'w-full rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-text outline-none placeholder:text-text-faint focus:border-accent';

export function LoginForm() {
  const [state, formAction, isPending] = useActionState(authenticate, initialState);

  return (
    <form action={formAction} method="post" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="email"
          className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
        >
          {AUTH.email}
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className={inputClass}
          placeholder="you@example.com"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="password"
          className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
        >
          {AUTH.password}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          minLength={6}
          className={inputClass}
          placeholder={AUTH.passwordHint}
        />
      </div>

      {state.error ? (
        <p role="alert" className="text-sm text-incorrect">
          {state.error}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap gap-3">
        <SubmitButton
          label={AUTH.signIn}
          pendingLabel={AUTH.working}
          isPending={isPending}
          name="intent"
          value="signin"
        />
        <SubmitButton
          label={AUTH.signUp}
          pendingLabel={AUTH.working}
          isPending={isPending}
          variant="secondary"
          name="intent"
          value="signup"
        />
      </div>
    </form>
  );
}
