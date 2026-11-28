import { MARKETS, REGRET_FIELDS, type RegretField } from '@/lib/domain/limits';
import { isEarlySettlement } from '@/lib/domain/settlement';

import {
  CALIBRATION_BUCKET_SIZE,
  MIN_BUCKET_FOR_CONCLUSION,
  type ActivitySummary,
  type CalibrationBucket,
  type GroupSummary,
  type RegretAverage,
  type Score,
  type ThesisSample,
} from './types';

/**
 * The arithmetic behind the analysis page.
 *
 * Every function here is pure: same input, same output, no clock, no IO, no
 * locale-dependent formatting. The clock is not consulted because "how long
 * until it settles" is a question about status, and status arrives in the input.
 *
 * Two rules are enforced by construction rather than by callers remembering:
 *
 * - **Only `initial_probability` feeds the calibration and the headline Brier
 *   score.** The frozen number is the forecast; the revised one is commentary
 *   written with hindsight available. Mixing them would let a reader improve
 *   their score by revising a thesis they were about to get wrong.
 * - **A missing value is `null`, never `0`.** An empty average is not zero, and
 *   a bucket with nothing in it has no observed frequency — not a frequency of
 *   zero. Every function returns `null` where the quantity does not exist.
 */

/** A thesis counts as settled when the database recorded an outcome. */
export function isSettled(sample: ThesisSample): boolean {
  return sample.outcome !== null && sample.resolvedAt !== null;
}

export function settledSamples(samples: readonly ThesisSample[]): ThesisSample[] {
  return samples.filter(isSettled);
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

/**
 * Brier score: the mean squared error of the probability, where the outcome is
 * 1 or 0.
 *
 *   brier = (1/n) · Σ (pᵢ − oᵢ)²      pᵢ = probability / 100,  oᵢ ∈ {0, 1}
 *
 * Lower is better; 0 is perfect and `BRIER_BASELINE` (0.25) is what always saying
 * 50% scores. `probability` selects the frozen number or the last revision — the
 * second is a diagnostic, never the headline (see the module comment).
 */
export function brierScore(
  samples: readonly ThesisSample[],
  probability: 'initial' | 'current' = 'initial',
): Score {
  const settled = settledSamples(samples);
  if (settled.length === 0) return { n: 0, value: null };

  const errors = settled.map((sample) => {
    const p = (probability === 'initial' ? sample.initialProbability : sample.currentProbability) / 100;
    const o = sample.outcome === true ? 1 : 0;
    return (p - o) ** 2;
  });

  return { n: settled.length, value: mean(errors) };
}

/**
 * Calibration, bucketed by the frozen probability.
 *
 * Every bucket is returned, including empty ones: a decile with no predictions
 * is a fact about the journal worth seeing (this reader has never said 90%), and
 * dropping the row would make the table look denser than the data is.
 *
 * A bucket never asserts anything on its own — `weak` marks the ones below the
 * threshold, and the page renders them without a trend line and without a
 * verdict.
 */
export function calibration(
  samples: readonly ThesisSample[],
  bucketSize: number = CALIBRATION_BUCKET_SIZE,
): CalibrationBucket[] {
  const settled = settledSamples(samples);
  const bucketCount = Math.ceil(100 / bucketSize);
  const buckets: CalibrationBucket[] = [];

  for (let index = 0; index < bucketCount; index += 1) {
    const lower = index * bucketSize;
    const upper = lower + bucketSize;

    const items = settled.filter(
      (sample) => sample.initialProbability >= lower && sample.initialProbability < upper,
    );

    buckets.push({
      index,
      lower,
      upper,
      n: items.length,
      meanPredicted: mean(items.map((sample) => sample.initialProbability)),
      observed: mean(items.map((sample) => (sample.outcome === true ? 100 : 0))),
      weak: items.length < MIN_BUCKET_FOR_CONCLUSION,
    });
  }

  return buckets;
}

/**
 * Per-dimension regret averages.
 *
 * Each dimension carries its own `n`, because they are answered independently:
 * "not applicable" is a decision, not a missing keystroke, and pooling the
 * dimensions into one average would let the most-answered dimension speak for
 * the others. Nulls are skipped, never read as 0.
 */
export function regretAverages(
  reviews: ReadonlyArray<Partial<Record<RegretField, number | null>>>,
): RegretAverage[] {
  return REGRET_FIELDS.map((field) => {
    const values: number[] = [];
    for (const review of reviews) {
      const value = review[field];
      if (typeof value === 'number') values.push(value);
    }
    return { field, n: values.length, value: mean(values) };
  });
}

function monthKey(iso: string): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  // Local month, matching the dates the rest of the app renders. A UTC slice
  // would put a submission made just after midnight in this timezone into the
  // previous month, contradicting the date shown on its own card.
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function groupSettled(
  samples: readonly ThesisSample[],
  key: (sample: ThesisSample) => string | null,
): GroupSummary[] {
  const groups = new Map<string, ThesisSample[]>();

  for (const sample of settledSamples(samples)) {
    const name = key(sample);
    if (name === null) continue;
    const bucket = groups.get(name) ?? [];
    bucket.push(sample);
    groups.set(name, bucket);
  }

  return [...groups.entries()]
    .map(([name, items]) => ({ key: name, n: items.length, brier: brierScore(items) }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * Settled theses by market, in the order the market list defines.
 *
 * Ordering by the closed set rather than alphabetically keeps the table stable
 * between renders and puts the reader's most-used market where the form puts it.
 */
export function byMarket(samples: readonly ThesisSample[]): GroupSummary[] {
  const order = new Map<string, number>(MARKETS.map((market, index) => [market, index]));
  return groupSettled(samples, (sample) => sample.market).sort(
    (a, b) => (order.get(a.key) ?? 99) - (order.get(b.key) ?? 99),
  );
}

/**
 * Settled theses by month.
 *
 * `submitted` groups by when the prediction was made — "am I getting better?".
 * `resolved` groups by when it was judged, which is noisier because a thesis
 * written in March can settle in June. The page shows the first by default.
 */
export function byPeriod(
  samples: readonly ThesisSample[],
  by: 'submitted' | 'resolved' = 'submitted',
): GroupSummary[] {
  return groupSettled(samples, (sample) =>
    monthKey(by === 'submitted' ? sample.submittedAt : (sample.resolvedAt ?? '')),
  );
}

/**
 * How many settled theses had their probability revised at least once.
 *
 * The secondary Brier score is computed over the same settled set, so for every
 * thesis never updated the two scores are identical. This count is what tells a
 * reader whether the difference between them is meaningful or is being carried
 * by three revisions out of thirty.
 */
export function updatedCount(samples: readonly ThesisSample[]): number {
  return settledSamples(samples).filter(
    (sample) => sample.currentProbability !== sample.initialProbability,
  ).length;
}

/**
 * The four counts the analysis page has to show, plus the two that make them
 * add up.
 *
 * `earlySettled` is a **subset** of `settled`, so the shares do not sum to 100.
 * That is a property of the thing being counted, not a bug: settling early is a
 * way of settling, and the page says so rather than hiding the double count.
 */
export function activitySummary(samples: readonly ThesisSample[]): ActivitySummary {
  const settled = settledSamples(samples);

  return {
    total: samples.length,
    settled: settled.length,
    cancelled: samples.filter((sample) => sample.status === 'cancelled').length,
    earlySettled: settled.filter(
      (sample) =>
        sample.resolvedAt !== null && isEarlySettlement(sample.resolveAt, sample.resolvedAt),
    ).length,
    overdue: samples.filter((sample) => sample.status === 'pending_resolution').length,
    active: samples.filter((sample) => sample.status === 'active').length,
  };
}

/** A share of a whole, or null when there is no whole yet. */
export function share(count: number, total: number): number | null {
  return total === 0 ? null : count / total;
}
