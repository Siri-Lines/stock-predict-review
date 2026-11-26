'use client';

import { useActionState } from 'react';

import { authenticate, type AuthState } from './actions';

const initialState: AuthState = {};

export function LoginForm() {
  const [state, formAction, isPending] = useActionState(authenticate, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="email"
          className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
        >
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-text outline-none placeholder:text-text-faint focus:border-accent"
          placeholder="you@example.com"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="password"
          className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint"
        >
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          minLength={6}
          className="rounded-[var(--radius-input)] border border-border bg-surface px-3 py-2 text-text outline-none placeholder:text-text-faint focus:border-accent"
          placeholder="at least 6 characters"
        />
      </div>

      {state.error ? (
        <p role="alert" className="text-sm text-incorrect">
          {state.error}
        </p>
      ) : null}

      <div className="mt-2 flex gap-3">
        <button
          type="submit"
          name="intent"
          value="signin"
          disabled={isPending}
          className="rounded-[var(--radius-input)] bg-accent px-4 py-2 text-sm font-medium text-bg transition-colors hover:bg-accent-hover disabled:opacity-50"
        >
          {isPending ? 'Working…' : 'Sign in'}
        </button>
        <button
          type="submit"
          name="intent"
          value="signup"
          disabled={isPending}
          className="rounded-[var(--radius-input)] border border-border px-4 py-2 text-sm font-medium text-text transition-colors hover:border-border-strong disabled:opacity-50"
        >
          Create account
        </button>
      </div>
    </form>
  );
}
