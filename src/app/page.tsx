import Link from 'next/link';

import { signOut } from '@/app/login/actions';
import { getCurrentUser } from '@/lib/auth';
import { APP_NAME } from '@/lib/constants';

/**
 * Placeholder. Stage 1b verifies the toolchain, the data access layer and auth
 * wiring — there is no thesis UI yet, by design.
 */
export default async function HomePage() {
  const user = await getCurrentUser();

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-8 px-6 py-16">
      <header className="flex flex-col gap-2">
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint">
          Stage 1b · Data access + auth
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">{APP_NAME}</h1>
        <p className="max-w-prose text-text-muted">
          Frozen database core, typed data access layer, and session wiring.
          No product screens yet.
        </p>
      </header>

      <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
        <h2 className="mb-3 text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint">
          Session
        </h2>
        {user ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm text-text">{user.email}</span>
              <span className="tnum text-xs text-text-faint">{user.id}</span>
            </div>
            <form action={signOut}>
              <button
                type="submit"
                className="rounded-[var(--radius-input)] border border-border px-3 py-1.5 text-sm text-text-muted transition-colors hover:border-border-strong hover:text-text"
              >
                Sign out
              </button>
            </form>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="text-sm text-text-muted">Not signed in.</span>
            <Link
              href="/login"
              className="rounded-[var(--radius-input)] bg-accent px-3 py-1.5 text-sm font-medium text-bg transition-colors hover:bg-accent-hover"
            >
              Sign in
            </Link>
          </div>
        )}
      </section>

      <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
        <h2 className="mb-3 text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint">
          Token check
        </h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-text-muted">Price signal</dt>
          <dd className="tnum flex items-center gap-2 font-medium">
            <span className="text-signal-up">▲ +2.41%</span>
            <span className="text-signal-down">▼ -0.87%</span>
            <span className="text-text-faint">
              — colour + glyph, never colour alone
            </span>
          </dd>
          <dt className="text-text-muted">Verdict</dt>
          <dd className="flex items-center gap-2">
            <span className="text-correct">settled true</span>
            <span className="text-incorrect">settled false</span>
          </dd>
        </dl>
      </section>
    </main>
  );
}
