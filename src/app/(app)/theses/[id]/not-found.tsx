import Link from 'next/link';

import { UI } from '@/lib/i18n/strings';

/**
 * Shown for a malformed id, a non-existent thesis, and a thesis owned by someone
 * else — one page for all three, because distinguishing them would tell a
 * visitor that an id exists.
 */
export default function ThesisNotFound() {
  return (
    <div className="rounded-[var(--radius-card)] border border-border bg-surface px-5 py-10 text-center">
      <h1 className="text-sm font-medium text-text">{UI.notFound.title}</h1>
      <p className="mx-auto mt-2 max-w-prose text-sm text-text-muted">{UI.notFound.body}</p>
      <Link
        href="/theses"
        className="mt-5 inline-block rounded-[var(--radius-input)] border border-border px-3 py-1.5 text-sm text-text-muted hover:border-border-strong hover:text-text"
      >
        {UI.detail.backToList}
      </Link>
    </div>
  );
}
