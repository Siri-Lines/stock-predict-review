import Link from 'next/link';
import type { ReactNode } from 'react';

import { ErrorPanel } from '@/components/domain/error-panel';
import { countTrades, listReviewScores, listThesisSamples } from '@/lib/db/queries';
import { createServerSupabase } from '@/lib/db/server';
import { formatAverage, formatDelta, formatScore, formatShare } from '@/lib/format';
import { MARKET_LABELS, REGRET_LABELS, UI } from '@/lib/i18n/strings';
import {
  activitySummary,
  brierScore,
  byMarket,
  byPeriod,
  calibration,
  regretAverages,
  share,
  settledSamples,
  updatedCount,
} from '@/lib/stats/metrics';
import {
  BRIER_BASELINE,
  MIN_BUCKET_FOR_CONCLUSION,
  MIN_SETTLED_FOR_CONCLUSION,
  type Score,
} from '@/lib/stats/types';

export const metadata = { title: UI.analysis.title };

/**
 * The analysis page.
 *
 * Every number on this page comes from a pure function in `src/lib/stats`, and
 * every one of them is shown next to its own n. That is the whole design: the
 * page is not allowed to say anything the sample cannot carry.
 *
 * Three rules it follows literally:
 *
 * 1. **The headline score uses the frozen probability.** Revisions are reported
 *    separately and labelled, because a probability revised with hindsight
 *    available is a different quantity from a forecast.
 * 2. **Small samples are shown, not hidden, and not concluded from.** Below the
 *    thresholds the numbers stay on screen with their n and the copy says they
 *    are not evidence.
 * 3. **No interpretive verdicts.** It reports "平均预测 55%，实际发生 60%" and
 *    stops. It does not report that the reader is overconfident — that is a claim
 *    about a person, drawn from a handful of coin flips.
 */

function Section({
  title,
  body,
  children,
}: {
  title: string;
  body?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-surface p-5">
      <h2 className="text-sm font-medium text-text">{title}</h2>
      {body ? <p className="mt-1 max-w-prose text-sm text-text-muted">{body}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** A labelled figure. The note is where the caveat goes, next to the number. */
function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] uppercase tracking-[0.14em] text-text-faint">{label}</span>
      <span className="tnum text-lg font-semibold tracking-tight text-text">{value}</span>
      {note ? <span className="text-xs text-text-muted">{note}</span> : null}
    </div>
  );
}

function Table({
  head,
  children,
}: {
  head: readonly string[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left">
            {head.map((label, index) => (
              <th
                key={label}
                scope="col"
                className={`pb-2 pr-4 text-[11px] font-medium uppercase tracking-[0.14em] text-text-faint ${
                  index === 0 ? '' : 'text-right'
                }`}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Cell({ children, muted = false }: { children: ReactNode; muted?: boolean }) {
  return (
    <td className={`py-2 pr-4 text-right tnum ${muted ? 'text-text-faint' : 'text-text'}`}>
      {children}
    </td>
  );
}

/**
 * A score with the fact that it may not be evidence.
 *
 * `insufficient` never suppresses the number — it puts the qualification beside
 * it. Hiding a small sample and showing a misleading one are both failures; the
 * fix is to show the number and say how much weight it carries.
 */
function ScoreBlock({
  label,
  score,
  tag,
  note,
}: {
  label: string;
  score: Score;
  tag?: string;
  note?: string;
}) {
  return (
    <div className="flex flex-col gap-1 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="text-[11px] uppercase tracking-[0.14em] text-text-faint">{label}</span>
        {tag ? (
          <span className="rounded-[var(--radius-input)] border border-border px-1.5 py-0.5 text-[11px] text-text-muted">
            {tag}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="tnum text-2xl font-semibold tracking-tight text-text">
          {formatScore(score.value)}
        </span>
        <span className="tnum text-xs text-text-muted">n = {score.n}</span>
      </div>
      {note ? <p className="max-w-prose text-xs text-text-muted">{note}</p> : null}
    </div>
  );
}

export default async function AnalysisPage() {
  const db = await createServerSupabase();

  const [samplesResult, reviewsResult, tradesResult] = await Promise.all([
    listThesisSamples(db),
    listReviewScores(db),
    countTrades(db),
  ]);

  if (!samplesResult.ok) return <ErrorPanel code={samplesResult.error.code} />;

  const samples = samplesResult.data;
  const reviews = reviewsResult.ok ? reviewsResult.data : [];
  const tradeCounts = tradesResult.ok ? tradesResult.data : null;

  const settled = settledSamples(samples);
  const counts = activitySummary(samples);
  const enough = settled.length >= MIN_SETTLED_FOR_CONCLUSION;

  // ---- the empty journal: nothing to analyse yet ------------------------
  if (samples.length === 0) {
    return (
      <div className="flex flex-col gap-5">
        <header>
          <h1 className="text-xl font-semibold tracking-tight">{UI.analysis.title}</h1>
          <p className="mt-1 text-sm text-text-muted">{UI.analysis.body}</p>
        </header>

        <section className="rounded-[var(--radius-card)] border border-border bg-surface px-5 py-10 text-center">
          <h2 className="text-sm font-medium text-text">{UI.analysis.emptyTitle}</h2>
          <p className="mx-auto mt-2 max-w-prose text-sm text-text-muted">
            {UI.analysis.emptyBody}
          </p>
          <Link
            href="/theses/new"
            className="mt-5 inline-block rounded-[var(--radius-input)] bg-accent px-3 py-1.5 text-sm font-medium text-bg hover:bg-accent-hover"
          >
            {UI.analysis.emptyAction}
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">{UI.analysis.title}</h1>
        <p className="mt-1 text-sm text-text-muted">{UI.analysis.body}</p>
      </header>

      {/* The composition is shown even with no settled theses: "0 已结算 / 3
          取消" is itself the most informative thing the page can say. */}
      <Section title={UI.analysis.activity.title} body={UI.analysis.activity.body}>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <Stat
              label={UI.analysis.activity.settled}
              value={String(counts.settled)}
              note={shareNote(counts.settled, counts.total)}
            />
          </div>
          <div>
            <Stat
              label={UI.analysis.activity.cancelled}
              value={String(counts.cancelled)}
              note={shareNote(counts.cancelled, counts.total)}
            />
          </div>
          <div>
            <Stat
              label={UI.analysis.activity.overdue}
              value={String(counts.overdue)}
              note={shareNote(counts.overdue, counts.total)}
            />
          </div>
          <div>
            <Stat
              label={UI.analysis.activity.active}
              value={String(counts.active)}
              note={shareNote(counts.active, counts.total)}
            />
          </div>
        </dl>

        <p className="mt-4 text-xs text-text-muted">
          {UI.analysis.activity.total(counts.total)} ·{' '}
          {UI.analysis.activity.early}: <span className="tnum">{counts.earlySettled}</span>（
          {formatShare(share(counts.earlySettled, counts.total))}）。{UI.analysis.activity.earlyNote}
        </p>
        <p className="mt-1 max-w-prose text-xs text-text-muted">
          {UI.analysis.activity.cancelledNote}
        </p>
      </Section>

      {settled.length === 0 ? (
        <section className="rounded-[var(--radius-card)] border border-border bg-surface px-5 py-8">
          <h2 className="text-sm font-medium text-text">
            {UI.analysis.openOnlyTitle(samples.length - counts.cancelled)}
          </h2>
          <p className="mt-2 max-w-prose text-sm text-text-muted">{UI.analysis.openOnlyBody}</p>
          <Link
            href="/theses?status=pending_resolution"
            className="mt-4 inline-block rounded-[var(--radius-input)] border border-border px-3 py-1.5 text-sm text-text-muted hover:border-border-strong hover:text-text"
          >
            {UI.analysis.activity.overdue}
          </Link>
        </section>
      ) : (
        <>
          {!enough ? (
            <section className="rounded-[var(--radius-card)] border border-warn bg-surface px-5 py-4">
              <h2 className="text-sm font-medium text-warn">
                {UI.analysis.insufficientTitle(settled.length, MIN_SETTLED_FOR_CONCLUSION)}
              </h2>
              <p className="mt-1 max-w-prose text-sm text-text-muted">
                {UI.analysis.insufficientBody(MIN_SETTLED_FOR_CONCLUSION)}
              </p>
            </section>
          ) : null}

          <Section title={UI.analysis.brier.title} body={UI.analysis.brier.body}>
            <div className="flex flex-col gap-4">
              <ScoreBlock
                label={UI.analysis.brier.primary}
                score={brierScore(samples)}
                note={baselineNote(brierScore(samples).value)}
              />
              <ScoreBlock
                label={UI.analysis.brier.secondary}
                tag={UI.analysis.brier.secondaryTag}
                score={brierScore(samples, 'current')}
                note={UI.analysis.brier.secondaryNote(updatedCount(samples), settled.length)}
              />
            </div>
          </Section>

          <Section title={UI.analysis.calibration.title} body={UI.analysis.calibration.body}>
            <Table
              head={[
                UI.analysis.calibration.bucket,
                UI.analysis.calibration.n,
                UI.analysis.calibration.predicted,
                UI.analysis.calibration.observed,
                UI.analysis.calibration.gap,
              ]}
            >
              {calibration(samples).map((bucket) => {
                const empty = bucket.n === 0;
                const weak = bucket.weak && !empty;
                const gap =
                  bucket.observed === null || bucket.meanPredicted === null
                    ? null
                    : bucket.observed - bucket.meanPredicted;

                return (
                  <tr key={bucket.index} className="border-b border-border last:border-b-0">
                    <td className={`py-2 pr-4 tnum ${empty ? 'text-text-faint' : 'text-text'}`}>
                      {bucketLabel(bucket.lower, bucket.upper)}
                      {weak ? (
                        <span className="ml-2 rounded-[var(--radius-input)] border border-border px-1.5 py-0.5 text-[11px] text-text-faint">
                          {UI.analysis.calibration.weak}
                        </span>
                      ) : null}
                    </td>
                    <Cell muted={empty}>{empty ? '0' : bucket.n}</Cell>
                    <Cell muted={empty}>{formatAverage(bucket.meanPredicted, 0)}</Cell>
                    <Cell muted={empty}>{formatAverage(bucket.observed, 0)}</Cell>
                    <Cell muted={empty || weak}>{gap === null ? '—' : formatDelta(gap, 0)}</Cell>
                  </tr>
                );
              })}
            </Table>
            <p className="mt-3 text-xs text-text-faint">
              {UI.analysis.calibration.weakNote(MIN_BUCKET_FOR_CONCLUSION)}
            </p>
          </Section>

          <Section title={UI.analysis.regret.title} body={UI.analysis.regret.body}>
            <Table
              head={[UI.analysis.regret.dimension, UI.analysis.regret.n, UI.analysis.regret.mean]}
            >
              {regretAverages(reviews).map((item) => (
                <tr key={item.field} className="border-b border-border last:border-b-0">
                  <td className={`py-2 pr-4 ${item.n === 0 ? 'text-text-faint' : 'text-text'}`}>
                    {REGRET_LABELS[item.field].label}
                  </td>
                  <Cell muted={item.n === 0}>{item.n}</Cell>
                  <Cell muted={item.n === 0}>{formatAverage(item.value)}</Cell>
                </tr>
              ))}
            </Table>
            {reviews.length === 0 ? (
              <p className="mt-3 text-xs text-text-faint">{UI.analysis.regret.none}</p>
            ) : null}
          </Section>

          <Section title={UI.analysis.market.title} body={UI.analysis.market.body}>
            <GroupTable groups={byMarket(samples)} firstColumn={UI.analysis.market.market} labelOf={marketLabel} />
          </Section>

          <Section title={UI.analysis.period.title} body={UI.analysis.period.body}>
            <GroupTable groups={byPeriod(samples)} firstColumn={UI.analysis.period.month} labelOf={(key) => key} />
          </Section>
        </>
      )}

      {tradeCounts !== null ? (
        <Section title={UI.analysis.trades.title} body={UI.analysis.trades.body}>
          <dl className="grid grid-cols-3 gap-4">
            <Stat label={UI.analysis.trades.total} value={String(tradeCounts.total)} />
            <Stat label={UI.analysis.trades.linked} value={String(tradeCounts.linked)} />
            <Stat
              label={UI.analysis.trades.unlinked}
              value={String(Math.max(0, tradeCounts.total - tradeCounts.linked))}
            />
          </dl>
        </Section>
      ) : null}
    </div>
  );
}

/** `0–9`, `10–19`, … — the bucket's range as a reader would say it. */
function bucketLabel(lower: number, upper: number): string {
  return `${lower === 0 ? 1 : lower}–${upper - 1}`;
}

/**
 * A count's share of the whole, labelled.
 *
 * The bare percentage was ambiguous — "取消 3 / 25%" could be read as a quarter
 * of the settled theses rather than a quarter of everything. Naming the
 * denominator in the note costs four words and removes the guess.
 */
function shareNote(count: number, total: number): string {
  return `${UI.analysis.activity.shareOfTotal} ${formatShare(share(count, total))}`;
}

function marketLabel(key: string): string {
  return MARKET_LABELS[key] ?? key;
}

/**
 * The comparison to the 50% baseline, phrased as arithmetic.
 *
 * It says "0.125 lower than the baseline", not "good calibration". A comparison
 * of two numbers is a fact; the interpretation of that comparison is the reader's
 * to make, and this page does not make it for them.
 */
function baselineNote(score: number | null): string {
  const baseline = `${UI.analysis.brier.baseline} ${formatScore(BRIER_BASELINE)}。${UI.analysis.brier.baselineNote}`;
  if (score === null) return baseline;

  const difference = BRIER_BASELINE - score;
  // Match the precision the score is displayed at, so "same" means the same
  // thing on screen and in the sentence.
  if (Math.abs(difference) < 0.0005) return `${UI.analysis.brier.deltaSame}。${baseline}`;

  const sentence =
    difference > 0
      ? UI.analysis.brier.deltaBetter(formatScore(difference))
      : UI.analysis.brier.deltaWorse(formatScore(-difference));

  return `${sentence}。${baseline}`;
}

function GroupTable({
  groups,
  firstColumn,
  labelOf,
}: {
  groups: ReadonlyArray<{ key: string; n: number; brier: Score }>;
  firstColumn: string;
  labelOf: (key: string) => string;
}) {
  if (groups.length === 0) {
    return <p className="text-sm text-text-faint">{UI.analysis.calibration.noData}</p>;
  }

  return (
    <Table head={[firstColumn, UI.analysis.calibration.n, UI.analysis.brier.primary]}>
      {groups.map((group) => (
        <tr key={group.key} className="border-b border-border last:border-b-0">
          <td className="py-2 pr-4 text-text">{labelOf(group.key)}</td>
          <Cell>{group.n}</Cell>
          <Cell>{formatScore(group.brier.value)}</Cell>
        </tr>
      ))}
    </Table>
  );
}
