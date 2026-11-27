import Link from 'next/link';

import { ErrorPanel } from '@/components/domain/error-panel';
import { listTheses, listTrades } from '@/lib/db/queries';
import { createServerSupabase } from '@/lib/db/server';
import { formatDateTime } from '@/lib/format';
import { SIDE_LABELS, UI } from '@/lib/i18n/strings';

export const metadata = { title: UI.trades.title };

/**
 * The trade log.
 *
 * Trades are editable and deletable by design — a fill is a fact about the
 * world, not a claim about what you believed — and the list says so by being an
 * ordinary list, not a ledger. What must never change lives elsewhere.
 *
 * The thesis column is resolved from a second read rather than an embedded
 * join: the number of theses is small, and one explicit map is easier to follow
 * than PostgREST's relationship syntax.
 */
export default async function TradesPage() {
  const db = await createServerSupabase();
  const [trades, theses] = await Promise.all([listTrades(db), listTheses(db)]);

  if (!trades.ok) return <ErrorPanel code={trades.error.code} />;

  const rows = trades.data;
  const claims = new Map(theses.ok ? theses.data.map((t) => [t.id, t]) : []);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{UI.trades.title}</h1>
          <p className="mt-1 max-w-prose text-sm text-text-muted">{UI.trades.body}</p>
        </div>
        <Link
          href="/trades/new"
          className="rounded-[var(--radius-input)] bg-accent px-3 py-1.5 text-sm font-medium text-bg hover:bg-accent-hover"
        >
          {UI.trades.new}
        </Link>
      </header>

      {rows.length === 0 ? (
        <section className="rounded-[var(--radius-card)] border border-border bg-surface px-5 py-10 text-center">
          <h2 className="text-sm font-medium text-text">{UI.trades.empty.title}</h2>
          <p className="mx-auto mt-2 max-w-prose text-sm text-text-muted">{UI.trades.empty.body}</p>
          <Link
            href="/trades/new"
            className="mt-5 inline-block rounded-[var(--radius-input)] bg-accent px-3 py-1.5 text-sm font-medium text-bg hover:bg-accent-hover"
          >
            {UI.trades.empty.action}
          </Link>
        </section>
      ) : (
        <ul className="rounded-[var(--radius-card)] border border-border bg-surface">
          {rows.map((trade, index) => {
            const linked = trade.thesisIds
              .map((id) => claims.get(id))
              .filter((thesis): thesis is NonNullable<typeof thesis> => Boolean(thesis));

            return (
              <li
                key={trade.id}
                className={`flex flex-col gap-1.5 px-4 py-3 sm:px-5 ${
                  index === 0 ? '' : 'border-t border-border'
                }`}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="flex flex-wrap items-baseline gap-2">
                    <span className="tnum text-sm font-medium text-text">{trade.assetSymbol}</span>
                    <span className="text-xs text-text-muted">
                      {SIDE_LABELS[trade.side] ?? trade.side}
                    </span>
                    <span className="tnum text-sm text-text">{trade.quantity}</span>
                    <span className="text-xs text-text-faint">@</span>
                    <span className="tnum text-sm text-text">{trade.price}</span>
                    <span className="text-xs text-text-faint">{trade.currency}</span>
                  </span>
                  <span className="tnum text-xs text-text-faint">
                    {formatDateTime(trade.tradedAt)}
                  </span>
                </div>

                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs">
                  {trade.fees !== 0 ? (
                    <span className="tnum text-text-faint">
                      {UI.trades.fees} {trade.fees}
                    </span>
                  ) : null}
                  {trade.broker ? <span className="text-text-faint">{trade.broker}</span> : null}
                  {linked.length === 0 ? (
                    <span className="text-text-faint">{UI.trades.noLinkedThesis}</span>
                  ) : (
                    linked.map((thesis) => (
                      <Link
                        key={thesis.id}
                        href={`/theses/${thesis.id}`}
                        className="max-w-full truncate text-text-muted underline underline-offset-2 hover:text-text"
                      >
                        {thesis.assetSymbol} · {thesis.claim}
                      </Link>
                    ))
                  )}
                </div>

                {trade.notes ? (
                  <p className="whitespace-pre-wrap text-xs text-text-muted">{trade.notes}</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
