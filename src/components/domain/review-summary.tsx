import type { ThesisReview } from '@/lib/db/queries';
import { REGRET_FIELDS } from '@/lib/domain/limits';
import { formatDateTime } from '@/lib/format';
import { REGRET_LABELS, UI } from '@/lib/i18n/strings';

/**
 * A review that already exists.
 *
 * There is no edit control and no delete control, here or anywhere: the row is
 * immutable at the trigger level and unique per thesis, so offering one would be
 * a button that can only fail. The panel is read-only by construction.
 */
export function ReviewSummary({ review }: { review: ThesisReview }) {
  const texts = [
    { label: UI.review.mainReason, value: review.mainReason },
    { label: UI.review.lesson, value: review.lesson },
    { label: UI.review.redoPlan, value: review.redoPlan },
  ];

  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium text-text">{UI.review.savedTitle}</h2>
        <span className="tnum text-xs text-text-faint">
          {UI.review.savedAt} {formatDateTime(review.createdAt)}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {REGRET_FIELDS.map((field) => {
          const score = review.scores[field];
          return (
            <div key={field} className="flex flex-col gap-0.5">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-text-faint">
                {REGRET_LABELS[field].label}
              </dt>
              <dd className={`text-sm ${score === null ? 'text-text-faint' : 'tnum text-text'}`}>
                {score === null ? UI.review.notApplicable : UI.review.scoreSuffix(score)}
              </dd>
            </div>
          );
        })}
      </dl>

      <div className="mt-5 flex flex-col gap-3 border-t border-border pt-4">
        {texts
          .filter((entry) => entry.value)
          .map((entry) => (
            <div key={entry.label}>
              <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint">
                {entry.label}
              </h3>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-text">
                {entry.value}
              </p>
            </div>
          ))}
      </div>

      <p className="mt-4 text-xs text-text-faint">{UI.review.lockedNotice}</p>
    </section>
  );
}
