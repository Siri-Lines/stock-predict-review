import Link from 'next/link';

import { ErrorPanel } from '@/components/domain/error-panel';
import { StatusFilter } from '@/components/domain/status-filter';
import { ThesisCard } from '@/components/domain/thesis-card';
import { listTheses } from '@/lib/db/queries';
import { createServerSupabase } from '@/lib/db/server';
import { THESIS_STATUSES, type ThesisStatus } from '@/lib/domain/limits';
import { UI } from '@/lib/i18n/strings';

export const metadata = { title: UI.theses };

function parseStatus(raw: string | undefined): ThesisStatus | undefined {
  return (THESIS_STATUSES as readonly string[]).includes(raw ?? '')
    ? (raw as ThesisStatus)
    : undefined;
}

/**
 * The journal index.
 *
 * Reads go through `listTheses()` and RLS scopes them to the signed-in user, so
 * the query has no `user_id` filter — adding one would suggest the database is
 * not enforcing it.
 *
 * The filter is a URL parameter applied in the query, not in the component, so
 * the database decides which rows exist and the badge cannot disagree with the
 * filter. The overdue count is fetched separately because it is a claim about
 * the whole journal, not about the filtered view.
 */
export default async function ThesesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const status = parseStatus((await searchParams).status);
  const db = await createServerSupabase();

  const [result, overdueResult] = await Promise.all([
    listTheses(db, status ? { status } : {}),
    listTheses(db, { status: 'pending_resolution' }),
  ]);

  if (!result.ok) return <ErrorPanel code={result.error.code} />;

  const theses = result.data;
  const overdueCount = overdueResult.ok ? overdueResult.data.length : 0;

  return (
    <div className="flex flex-col gap-5">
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

      {overdueCount > 0 && status !== 'pending_resolution' ? (
        <p className="rounded-[var(--radius-input)] border border-warn bg-surface px-4 py-2 text-sm text-warn">
          <Link href="/theses?status=pending_resolution" className="underline underline-offset-2">
            {UI.filter.overdueBanner(overdueCount)}
          </Link>
        </p>
      ) : null}

      <StatusFilter current={status} />

      {theses.length === 0 ? (
        <section className="rounded-[var(--radius-card)] border border-border bg-surface px-5 py-10 text-center">
          {status ? (
            <>
              <h2 className="text-sm font-medium text-text">{UI.filter.emptyForFilter}</h2>
              <Link
                href="/theses"
                className="mt-4 inline-block rounded-[var(--radius-input)] border border-border px-3 py-1.5 text-sm text-text-muted hover:border-border-strong hover:text-text"
              >
                {UI.filter.clear}
              </Link>
            </>
          ) : (
            <>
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
            </>
          )}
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
