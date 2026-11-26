import Link from 'next/link';

import type { DomainErrorCode } from '@/lib/db/errors';
import { errorMessage, UI } from '@/lib/i18n/strings';

/**
 * A failed read is a rendered state, not a thrown exception.
 *
 * The data access layer returns `Result`, so a page can decide what to show.
 * That matters here because the copy is mapped from the domain code: the reader
 * sees "找不到这条观点" instead of a PostgREST message, and nothing about the
 * query leaks into the page.
 */
export function ErrorPanel({ code, id }: { code: DomainErrorCode; id?: string }) {
  return (
    <section
      role="alert"
      className="rounded-[var(--radius-card)] border border-incorrect bg-surface p-5"
    >
      <p className="text-sm text-text">{errorMessage(code)}</p>
      {id ? <p className="mt-1 text-xs text-text-faint tnum">{id}</p> : null}
      <Link
        href="/theses"
        className="mt-4 inline-block rounded-[var(--radius-input)] border border-border px-3 py-1.5 text-sm text-text-muted hover:border-border-strong hover:text-text"
      >
        {UI.detail.backToList}
      </Link>
    </section>
  );
}
