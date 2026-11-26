import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

import { AppendUpdateForm } from '@/components/domain/append-update-form';
import { ErrorPanel } from '@/components/domain/error-panel';
import { EventTimeline } from '@/components/domain/event-timeline';
import { StatusBadge } from '@/components/domain/status-badge';
import { getThesis, listEvents, type ThesisDetail } from '@/lib/db/queries';
import { createServerSupabase } from '@/lib/db/server';
import { thesisIdSchema } from '@/lib/domain/schemas';
import { formatDate, formatDateTime, formatPrice, formatProbability } from '@/lib/format';
import { DIRECTION_LABELS, errorMessage, MARKET_LABELS, UI } from '@/lib/i18n/strings';

/**
 * One frozen record, read-only, plus the two things that can still happen to it:
 * another event, or nothing.
 *
 * A missing row and a row owned by somebody else both become `notFound()`. The
 * page must not tell a visitor which of the two it was — RLS already refuses to
 * return the row, and turning that silence into "this exists but is not yours"
 * would leak the id's validity.
 */

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[11px] uppercase tracking-[0.14em] text-text-faint">{label}</dt>
      <dd className="text-sm text-text">{children}</dd>
    </div>
  );
}

function Narrative({ title, body }: { title: string; body: string | null }) {
  if (!body) return null;
  return (
    <section>
      <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint">
        {title}
      </h2>
      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-text">{body}</p>
    </section>
  );
}

function Header({ thesis }: { thesis: ThesisDetail }) {
  return (
    <header className="flex flex-col gap-3">
      <Link href="/theses" className="text-xs text-text-faint hover:text-text">
        ← {UI.detail.backToList}
      </Link>

      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <div className="flex items-baseline gap-2">
          <span className="tnum text-lg font-semibold tracking-tight">{thesis.assetSymbol}</span>
          <span className="text-xs text-text-faint">
            {MARKET_LABELS[thesis.market] ?? thesis.market}
          </span>
        </div>
        <StatusBadge status={thesis.status} />
      </div>

      <p className="text-base leading-relaxed text-text">{thesis.claim}</p>
    </header>
  );
}

export default async function ThesisDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // Checked before the query: PostgREST answers a malformed uuid with 22P02,
  // which maps to `unknown` and would render as "unexpected error" for what is
  // really a bad URL.
  if (!thesisIdSchema.safeParse(id).success) notFound();

  const db = await createServerSupabase();
  const [thesis, events] = await Promise.all([getThesis(db, id), listEvents(db, id)]);

  if (!thesis.ok) {
    if (thesis.error.code === 'not_found') notFound();
    return <ErrorPanel code={thesis.error.code} id={id} />;
  }

  const t = thesis.data;
  const canAppend = t.status === 'active' || t.status === 'pending_resolution';

  return (
    <div className="flex flex-col gap-6">
      <Header thesis={t} />

      <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label={UI.detail.currentProbability}>
            <span className="tnum">{formatProbability(t.currentProbability)}</span>
          </Field>
          <Field label={UI.detail.initialProbability}>
            <span className="tnum text-text-muted">{formatProbability(t.initialProbability)}</span>
          </Field>
          <Field label={UI.detail.resolveOn}>
            <span className="tnum">{formatDate(t.resolveAt)}</span>
          </Field>
          <Field label={UI.detail.frozenAt}>
            <span className="tnum text-text-muted">{formatDateTime(t.submittedAt)}</span>
          </Field>

          {t.direction ? (
            <Field label="方向">
              <span>{DIRECTION_LABELS[t.direction] ?? t.direction}</span>
            </Field>
          ) : null}

          {t.targetPrice !== null ? (
            <Field label={UI.detail.target}>
              <span className="tnum">{formatPrice(t.targetPrice, t.targetCurrency)}</span>
            </Field>
          ) : null}

          {t.initialPrice !== null ? (
            <Field label={UI.detail.priceAtSubmission}>
              <span className="tnum">{formatPrice(t.initialPrice, null)}</span>
              {t.initialPriceSource ? (
                <span className="mt-0.5 block text-xs text-text-faint">{t.initialPriceSource}</span>
              ) : null}
            </Field>
          ) : null}

          {t.outcome !== null ? (
            <Field label={UI.detail.outcome}>
              <span className={t.outcome ? 'text-correct' : 'text-incorrect'}>
                {t.outcome ? UI.detail.outcomeTrue : UI.detail.outcomeFalse}
              </span>
            </Field>
          ) : null}
        </dl>

        {t.invalidations.length > 0 ? (
          <div className="mt-5 border-t border-border pt-4">
            <h2 className="text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint">
              {UI.detail.invalidations}
            </h2>
            <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-sm text-text">
              {t.invalidations.map((condition) => (
                <li key={condition}>{condition}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-border bg-surface p-5">
        <Narrative title="论点" body={t.thesisText} />
        <Narrative title="看涨理由" body={t.bullCase} />
        <Narrative title="看跌理由" body={t.bearCase} />
      </section>

      {events.ok ? (
        <EventTimeline events={events.data} />
      ) : (
        <p
          role="alert"
          className="rounded-[var(--radius-card)] border border-incorrect bg-surface px-5 py-4 text-sm text-text"
        >
          {errorMessage(events.error.code)}
        </p>
      )}

      {canAppend ? (
        <AppendUpdateForm thesisId={t.id} />
      ) : (
        <p className="rounded-[var(--radius-card)] border border-border bg-surface px-5 py-4 text-sm text-text-muted">
          {UI.detail.lockedNotice}
        </p>
      )}

      <p className="text-xs text-text-faint">{UI.detail.frozenNotice}</p>
    </div>
  );
}
