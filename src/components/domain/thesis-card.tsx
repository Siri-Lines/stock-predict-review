import Link from 'next/link';

import type { ThesisSummary } from '@/lib/db/queries';
import { daysUntil, formatDate, formatProbability } from '@/lib/format';
import { MARKET_LABELS, UI } from '@/lib/i18n/strings';

import { StatusBadge } from './status-badge';

/**
 * One row of the journal.
 *
 * Every row answers three questions in a fixed reading order: what was claimed,
 * how likely I said it was, and when it settles. Probability is tabular and
 * always carries its unit; the status badge carries a word, not just a colour.
 *
 * An overdue thesis — settled date passed, still unresolved — is the one row
 * that needs a reader's attention today, so it gets a marker in the gutter as
 * well as the label. Colour and text, never colour alone.
 */
export function ThesisCard({ thesis }: { thesis: ThesisSummary }) {
  const remaining = daysUntil(thesis.resolveAt);
  const overdue = thesis.status === 'pending_resolution';
  /**
   * A countdown belongs to a record that can still change. Showing "还有 30 天"
   * beside an 已复盘 badge would describe a wait that has already ended — and it
   * is reachable, because a thesis may be settled before its resolve date.
   */
  const open = thesis.status === 'active' || overdue;

  return (
    <li className={`border-b border-border last:border-b-0 ${overdue ? 'border-l-2 border-l-warn' : ''}`}>
      <Link
        href={`/theses/${thesis.id}`}
        className="flex flex-col gap-2 px-4 py-4 hover:bg-surface-2 sm:px-5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="flex items-baseline gap-2">
            <span className="tnum text-sm font-medium text-text">{thesis.assetSymbol}</span>
            <span className="text-xs text-text-faint">
              {MARKET_LABELS[thesis.market] ?? thesis.market}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {overdue ? (
              <span className="text-xs text-warn">{UI.filter.overdueTag}</span>
            ) : null}
            <StatusBadge status={thesis.status} />
          </div>
        </div>

        <p className="line-clamp-2 text-sm text-text">{thesis.claim}</p>

        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-text-muted">
          <span className="tnum">
            {formatProbability(thesis.currentProbability)}
            {thesis.currentProbability !== thesis.initialProbability ? (
              <span className="text-text-faint">
                {' '}
                （初始 {formatProbability(thesis.initialProbability)}）
              </span>
            ) : null}
          </span>
          <span className="tnum">
            {UI.detail.resolveOn} {formatDate(thesis.resolveAt)}
          </span>
          <span className={overdue ? 'text-warn' : 'text-text-faint'}>
            {!open
              ? null
              : overdue
                ? // The badge beside this line already says 待结算; repeating the
                  // status here said the same word twice in a row. What the reader
                  // cannot get anywhere else is how late it is.
                  `已过期 ${Math.abs(remaining)} 天`
                : `还有 ${remaining} 天`}
          </span>
        </div>
      </Link>
    </li>
  );
}
