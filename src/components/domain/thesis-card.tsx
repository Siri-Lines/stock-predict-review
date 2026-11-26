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
 */
export function ThesisCard({ thesis }: { thesis: ThesisSummary }) {
  const remaining = daysUntil(thesis.resolveAt);
  const settled = thesis.status !== 'active';

  return (
    <li className="border-b border-border last:border-b-0">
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
          <StatusBadge status={thesis.status} />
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
          <span className="text-text-faint">
            {settled ? null : remaining > 0 ? `还有 ${remaining} 天` : '已到期，待结算'}
          </span>
        </div>
      </Link>
    </li>
  );
}
