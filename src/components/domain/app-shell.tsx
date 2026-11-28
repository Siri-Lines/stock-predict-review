import Link from 'next/link';
import type { ReactNode } from 'react';

import { signOut } from '@/app/login/actions';
import { requireUser } from '@/lib/auth';
import { APP_NAME } from '@/lib/constants';
import { UI } from '@/lib/i18n/strings';

/**
 * Chrome for the signed-in area.
 *
 * The guard lives here rather than in each page: one redirect covers every route
 * beneath it, so a new page cannot forget it. `/login` sits outside this layout
 * and is therefore unreachable from inside it, which is what keeps the redirect
 * loop impossible.
 *
 * Plain by instruction: no sticky header, no transitions, no icons.
 */
export async function AppShell({ children }: { children: ReactNode }) {
  const user = await requireUser();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-baseline gap-4">
            <Link href="/theses" className="text-sm font-semibold tracking-tight">
              {APP_NAME}
            </Link>
            <nav aria-label={UI.nav.label} className="flex items-center gap-4 text-sm">
              <Link href="/theses" className="text-text-muted hover:text-text">
                {UI.theses}
              </Link>
              <Link href="/trades" className="text-text-muted hover:text-text">
                {UI.trades.title}
              </Link>
              <Link href="/analysis" className="text-text-muted hover:text-text">
                {UI.analysis.title}
              </Link>
              <Link href="/theses/new" className="text-text-muted hover:text-text">
                {UI.newThesis}
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden max-w-[14rem] truncate text-xs text-text-faint sm:inline">
              {user.email}
            </span>
            <form action={signOut}>
              <button
                type="submit"
                className="rounded-[var(--radius-input)] border border-border px-3 py-1.5 text-xs text-text-muted hover:border-border-strong hover:text-text"
              >
                {UI.signOut}
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
