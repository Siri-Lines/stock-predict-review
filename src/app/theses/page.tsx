import Link from 'next/link';

import { ErrorPanel } from '@/components/domain/error-panel';
import { ThesisCard } from '@/components/domain/thesis-card';
import { listTheses } from '@/lib/db/queries';
import { createServerSupabase } from '@/lib/db/server';
import { UI } from '@/lib/i18n/strings';

export const metadata = { title: UI.theses };

/**
 * The journal index.
 *
 * Reads go through `listTheses()` and RLS scopes them to the signed-in user, so
 * the query has no `user_id` filter — adding one would suggest the database is
 * not enforcing it.
 */
export default async function ThesesPage() {
  const db = await createServerSupabase();
  const result = await listTheses(db);

  if (!result.ok) return <ErrorPanel code={result.error.code} />;

  const theses = result.data;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{UI.theses}</h1>
          <p className="mt-1 text-sm text-text-muted">
            {theses.length > 0 ? `共 ${theses.length} 条，按提交时间倒序。` : '还没有任何记录。'}
          </p>
        </div>
        <Link
          href="/theses/new"
          className="rounded-[var(--radius-input)] bg-accent px-3 py-1.5 text-sm font-medium text-bg hover:bg-accent-hover"
        >
          {UI.newThesis}
        </Link>
      </header>

      {theses.length === 0 ? (
        <section className="rounded-[var(--radius-card)] border border-border bg-surface px-5 py-10 text-center">
          <h2 className="text-sm font-medium text-text">{UI.emptyTheses.title}</h2>
          <p className="mx-auto mt-2 max-w-prose text-sm text-text-muted">
            {UI.emptyTheses.body}
          </p>
          <Link
            href="/theses/new"
            className="mt-5 inline-block rounded-[var(--radius-input)] bg-accent px-3 py-1.5 text-sm font-medium text-bg hover:bg-accent-hover"
          >
            {UI.emptyTheses.action}
          </Link>
        </section>
      ) : (
        <ul className="rounded-[var(--radius-card)] border border-border bg-surface">
          {theses.map((thesis) => (
            <ThesisCard key={thesis.id} thesis={thesis} />
          ))}
        </ul>
      )}
    </div>
  );
}
