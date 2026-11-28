import { describe, expect, it } from 'vitest';

import { daysBeforeResolve, isEarlySettlement, settlementDaysEarly } from '@/lib/domain/settlement';
import {
  activitySummary,
  brierScore,
  byMarket,
  byPeriod,
  calibration,
  isSettled,
  regretAverages,
  settledSamples,
  share,
  updatedCount,
} from '@/lib/stats/metrics';
import {
  BRIER_BASELINE,
  MIN_BUCKET_FOR_CONCLUSION,
  type CalibrationBucket,
  type GroupSummary,
  type ThesisSample,
} from '@/lib/stats/types';

/**
 * Hand-computed fixtures.
 *
 * Every expected number below is written out as arithmetic in the comment above
 * it. The point is that a reader can check the assertion with a calculator and a
 * pen, without running anything — which is the only way a statistics test can be
 * trusted. A fixture captured from the implementation would enshrine whatever the
 * implementation does, bugs included.
 */

/** Noon local, so a 30-day gap is 30 calendar days in every timezone. */
function iso(year: number, month: number, day: number): string {
  return new Date(year, month - 1, day, 12, 0, 0).toISOString();
}

function sample(overrides: Partial<ThesisSample> = {}): ThesisSample {
  return {
    market: 'CRYPTO',
    submittedAt: iso(2026, 3, 1),
    resolveAt: iso(2026, 6, 30),
    resolvedAt: iso(2026, 6, 30),
    initialProbability: 60,
    currentProbability: 60,
    outcome: true,
    status: 'resolved',
    ...overrides,
  };
}

/** Indexed access with the assertion the test means, and a message worth reading. */
function bucketAt(buckets: readonly CalibrationBucket[], index: number): CalibrationBucket {
  const bucket = buckets[index];
  if (!bucket) throw new Error(`no bucket ${index} of ${buckets.length}`);
  return bucket;
}

/**
 * Four settled theses, used for the score, the calibration and the groups.
 *
 *   #  p_initial  o    (p/100 − o)²
 *   1     80      1    (0.80 − 1)² = 0.0400
 *   2     60      0    (0.60 − 0)² = 0.3600
 *   3     90      1    (0.90 − 1)² = 0.0100
 *   4     30      0    (0.30 − 0)² = 0.0900
 *                      ─────────────────────
 *                      Σ = 0.5000    n = 4
 *                      mean = 0.5000 / 4 = 0.125
 *
 * One of them (#2) was revised from 60 to 40, which is the only reason the two
 * Brier scores differ.
 */
const FOUR: ThesisSample[] = [
  sample({
    market: 'US',
    initialProbability: 80,
    currentProbability: 80,
    outcome: true,
    submittedAt: iso(2026, 3, 1),
  }),
  sample({
    market: 'US',
    initialProbability: 60,
    currentProbability: 40,
    outcome: false,
    submittedAt: iso(2026, 3, 20),
  }),
  sample({
    market: 'CN',
    initialProbability: 90,
    currentProbability: 90,
    outcome: true,
    submittedAt: iso(2026, 4, 2),
  }),
  sample({
    market: 'CN',
    initialProbability: 30,
    currentProbability: 30,
    outcome: false,
    submittedAt: iso(2026, 4, 11),
  }),
];

/**
 * Three settled theses, worked out by hand — the smallest fixture that has one
 * of each kind of miss (a certain-but-wrong call dominates, a near-certain right
 * call barely counts).
 *
 *   #  p_initial  o    (p/100 − o)²
 *   1     70      1    (0.70 − 1)² = 0.0900
 *   2     60      0    (0.60 − 0)² = 0.3600
 *   3     80      1    (0.80 − 1)² = 0.0400
 *                      ─────────────────────
 *                      Σ = 0.4900    n = 3
 *                      mean = 0.4900 / 3 = 0.16333…
 */
const THREE: ThesisSample[] = [
  sample({ market: 'US', initialProbability: 70, currentProbability: 70, outcome: true }),
  sample({ market: 'US', initialProbability: 60, currentProbability: 60, outcome: false }),
  sample({ market: 'CN', initialProbability: 80, currentProbability: 80, outcome: true }),
];

describe('brierScore', () => {
  it('scores the frozen probability as a mean squared error', () => {
    // (0.04 + 0.36 + 0.01 + 0.09) / 4 = 0.5 / 4 = 0.125
    const score = brierScore(FOUR);
    expect(score.n).toBe(4);
    // `toBeCloseTo` rather than equality: 0.04 + 0.36 + 0.01 + 0.09 is not
    // exactly 0.5 in binary floating point, and a statistics test that fails on
    // the last bit would be testing the wrong thing.
    expect(score.value).toBeCloseTo(0.125, 12);
  });

  it('scores the hand-worked three-thesis example at 0.1633', () => {
    // (0.09 + 0.36 + 0.04) / 3 = 0.49 / 3 = 0.16333…
    const score = brierScore(THREE);
    expect(score.n).toBe(3);
    expect(score.value).toBeCloseTo(0.1633, 4);

    // The same claim without the rounding, so the fixture cannot drift away from
    // the working above: 0.09 + 0.36 + 0.04 is exactly 0.49.
    expect(score.value! * 3).toBeCloseTo(0.49, 12);

    // 0.1633 < 0.25, so this journal beat always saying 50% — by arithmetic that
    // fits on one line.
    expect(score.value!).toBeLessThan(BRIER_BASELINE);
  });

  it('scores the revised probability separately, never as part of the headline', () => {
    // #2 becomes (0.40 − 0)² = 0.16 instead of 0.36:
    // (0.04 + 0.16 + 0.01 + 0.09) / 4 = 0.30 / 4 = 0.075
    expect(brierScore(FOUR, 'current').value).toBeCloseTo(0.075, 12);
    // The default is the frozen number — the revised one has to be asked for.
    expect(brierScore(FOUR).value).toBeCloseTo(0.125, 12);
  });

  it('reports how many theses were revised at all', () => {
    // Only #2 moved from 60 to 40.
    expect(updatedCount(FOUR)).toBe(1);
  });

  it('beats the 50% baseline when the forecasts are better than coin flips', () => {
    // 0.125 < 0.25, so this journal is doing better than always saying 50%.
    expect(brierScore(FOUR).value!).toBeLessThan(BRIER_BASELINE);
  });

  it('is 0.25 for a forecaster who always says 50%, either outcome', () => {
    // (0.5 − 1)² = 0.25 and (0.5 − 0)² = 0.25 — the baseline is the same number
    // for a right call and a wrong one, which is what makes it a fair floor.
    const alwaysFifty = [
      sample({ initialProbability: 50, outcome: true }),
      sample({ initialProbability: 50, outcome: false }),
    ];
    expect(brierScore(alwaysFifty).value).toBe(BRIER_BASELINE);
  });

  it('is null, not zero, when nothing has settled', () => {
    expect(brierScore([])).toEqual({ n: 0, value: null });
  });

  it('ignores a thesis with no outcome', () => {
    const open = sample({ outcome: null, resolvedAt: null, status: 'active' });
    const score = brierScore([...FOUR, open]);
    // Same n: the open thesis is not in the denominator.
    expect(score.n).toBe(4);
    expect(score.value).toBeCloseTo(0.125, 12);
  });
});

describe('calibration', () => {
  it('puts each thesis in the decile of its *frozen* probability', () => {
    const buckets = calibration(FOUR);

    // Ten deciles, always, including the empty ones.
    expect(buckets).toHaveLength(10);

    const at = (index: number) => buckets[index];

    // #4: p = 30 → [30, 40), outcome false → observed 0%
    expect(at(3)).toMatchObject({ n: 1, meanPredicted: 30, observed: 0 });
    // #2: p = 60 → [60, 70), outcome false → observed 0%
    expect(at(6)).toMatchObject({ n: 1, meanPredicted: 60, observed: 0 });
    // #1: p = 80 → [80, 90), outcome true → observed 100%
    expect(at(8)).toMatchObject({ n: 1, meanPredicted: 80, observed: 100 });
    // #3: p = 90 → [90, 100), outcome true → observed 100%
    expect(at(9)).toMatchObject({ n: 1, meanPredicted: 90, observed: 100 });
  });

  it('never buckets by the revised probability', () => {
    // #2 was revised to 40. If the revised value were used it would land in
    // bucket 4 and bucket 6 would be empty; the frozen 60 keeps it in bucket 6.
    const buckets = calibration(FOUR);
    expect(bucketAt(buckets, 6).n).toBe(1);
    expect(bucketAt(buckets, 4).n).toBe(0);
  });

  it('keeps an empty bucket empty rather than reporting zero percent', () => {
    const empty = bucketAt(calibration(FOUR), 0);
    // p = 1–9: nothing here. No data is null, not a 0% hit rate.
    expect(empty).toMatchObject({ n: 0, meanPredicted: null, observed: null });
  });

  it('marks a bucket weak below the threshold and firm at it', () => {
    // Four in one bucket: still weak (4 < 5).
    expect(bucketAt(calibration(FOUR), 6).weak).toBe(true);

    // Five in [50, 60), three true and two false:
    //   meanPredicted = (50·5)/5 = 50
    //   observed      = (100 + 100 + 100 + 0 + 0)/5 = 300/5 = 60%
    const five = [
      sample({ initialProbability: 50, outcome: true }),
      sample({ initialProbability: 50, outcome: true }),
      sample({ initialProbability: 50, outcome: true }),
      sample({ initialProbability: 50, outcome: false }),
      sample({ initialProbability: 50, outcome: false }),
    ];
    const bucket = calibration(five)[5];

    expect(MIN_BUCKET_FOR_CONCLUSION).toBe(5);
    expect(bucket).toMatchObject({ n: 5, meanPredicted: 50, observed: 60, weak: false });
  });

  it('averages the probabilities within a bucket instead of assuming the midpoint', () => {
    // p = 51 and p = 52, one true and one false:
    //   meanPredicted = (51 + 52)/2 = 51.5   ← not the bucket midpoint, 55
    //   observed      = (100 + 0)/2  = 50%
    // Averaging matters: a bucket whose predictions cluster low would otherwise
    // be described as if they were centred.
    const two = [
      sample({ initialProbability: 51, outcome: true }),
      sample({ initialProbability: 52, outcome: false }),
    ];
    expect(calibration(two)[5]).toMatchObject({ n: 2, meanPredicted: 51.5, observed: 50 });
  });
});

describe('regretAverages', () => {
  it('averages each dimension over its own non-null answers', () => {
    const averages = regretAverages([
      // 判断 8 and 6 → mean 7; 时机 0 is a real value, not a missing one
      { thesisRegret: 8, timingRegret: 0 },
      // 判断 6; 时机 null → excluded
      { thesisRegret: 6, timingRegret: null },
      // only 仓位 4
      { positionRegret: 4 },
    ]);

    const byField = Object.fromEntries(averages.map((item) => [item.field, item]));

    // (8 + 6)/2 = 7
    expect(byField.thesisRegret).toEqual({ field: 'thesisRegret', n: 2, value: 7 });
    // A single 0 stays 0 — "no regret at all" is an answer.
    expect(byField.timingRegret).toEqual({ field: 'timingRegret', n: 1, value: 0 });
    expect(byField.positionRegret).toEqual({ field: 'positionRegret', n: 1, value: 4 });
    // Never answered: no average, not a zero.
    expect(byField.executionRegret).toEqual({ field: 'executionRegret', n: 0, value: null });
    expect(byField.opportunityRegret).toEqual({ field: 'opportunityRegret', n: 0, value: null });
  });

  it('returns all five dimensions even with no reviews at all', () => {
    const averages = regretAverages([]);
    expect(averages).toHaveLength(5);
    expect(averages.every((item) => item.n === 0 && item.value === null)).toBe(true);
  });
});

describe('grouping', () => {
  /** `groups.find` with the failure a reader wants: which key was missing. */
  function groupAt(groups: readonly GroupSummary[], key: string): GroupSummary {
    const group = groups.find((item) => item.key === key);
    if (!group) throw new Error(`no group ${key}; got ${groups.map((g) => g.key).join(', ')}`);
    return group;
  }

  it('reports n and a Brier score per market', () => {
    const groups = byMarket(FOUR);

    // US: 0.04 and 0.36 → (0.04 + 0.36)/2 = 0.20
    expect(groupAt(groups, 'US').n).toBe(2);
    expect(groupAt(groups, 'US').brier.value).toBeCloseTo(0.2, 10);

    // CN: 0.01 and 0.09 → (0.01 + 0.09)/2 = 0.05
    expect(groupAt(groups, 'CN').n).toBe(2);
    expect(groupAt(groups, 'CN').brier.value).toBeCloseTo(0.05, 10);

    // A market with no settled theses is absent, not a row of zeroes.
    expect(groups.map((group) => group.key)).not.toContain('CRYPTO');
  });

  it('orders markets by the closed set, not alphabetically', () => {
    // Alphabetically CN, CRYPTO, US; by the market list it is US, CN.
    expect(byMarket(FOUR).map((group) => group.key)).toEqual(['US', 'CN']);
  });

  it('groups by submission month, in chronological order', () => {
    const groups = byPeriod(FOUR);
    expect(groups.map((group) => group.key)).toEqual(['2026-03', '2026-04']);

    // March: #1 (0.04) and #2 (0.36) → 0.40/2 = 0.20
    expect(groupAt(groups, '2026-03').n).toBe(2);
    expect(groupAt(groups, '2026-03').brier.value).toBeCloseTo(0.2, 10);
  });

  it('groups by resolution month when asked', () => {
    const settled = [
      sample({ submittedAt: iso(2026, 3, 1), resolvedAt: iso(2026, 5, 9) }),
      sample({ submittedAt: iso(2026, 3, 2), resolvedAt: iso(2026, 6, 1) }),
    ];
    expect(byPeriod(settled, 'resolved').map((group) => group.key)).toEqual(['2026-05', '2026-06']);
    // The submission grouping would collapse both into one month.
    expect(byPeriod(settled, 'submitted').map((group) => group.key)).toEqual(['2026-03']);
  });
});

describe('activitySummary', () => {
  /**
   * Five theses: two settled (one of them early), one cancelled, one overdue,
   * one still running.
   *
   *   settled   2   (the #1 sample settled on its resolve date, the #2 sample
   *                  settled 30 days before its own)
   *   early     1   (a subset of settled, not a fifth category)
   *   cancelled 1
   *   overdue   1
   *   active    1
   *   total     5
   */
  const MIXED: ThesisSample[] = [
    sample({ outcome: true, status: 'reviewed', resolveAt: iso(2026, 6, 30), resolvedAt: iso(2026, 6, 30) }),
    sample({ outcome: false, status: 'resolved', resolveAt: iso(2026, 6, 30), resolvedAt: iso(2026, 5, 31) }),
    sample({ outcome: null, resolvedAt: null, status: 'cancelled' }),
    sample({ outcome: null, resolvedAt: null, status: 'pending_resolution' }),
    sample({ outcome: null, resolvedAt: null, status: 'active' }),
  ];

  it('counts each state', () => {
    expect(activitySummary(MIXED)).toEqual({
      total: 5,
      settled: 2,
      cancelled: 1,
      earlySettled: 1,
      overdue: 1,
      active: 1,
    });
  });

  it('nests early settlements inside settled rather than adding a fifth state', () => {
    const counts = activitySummary(MIXED);

    // The four mutually exclusive states account for all five, exactly.
    expect(counts.settled + counts.cancelled + counts.overdue + counts.active).toBe(counts.total);

    // Early settlement is a property of a settlement, so it is a subset: the
    // page must label it 其中 (of which), never present it as a separate slice.
    expect(counts.earlySettled).toBeGreaterThan(0);
    expect(counts.earlySettled).toBeLessThanOrEqual(counts.settled);
  });

  it('computes shares of the whole, and null when there is no whole', () => {
    // 2/5, 1/5, 1/5
    expect(share(2, 5)).toBe(0.4);
    expect(share(1, 5)).toBe(0.2);
    // A journal with nothing in it has no shares — 0% would be a lie.
    expect(share(0, 0)).toBeNull();
  });
});

describe('settlement timing', () => {
  it('counts whole calendar days between settlement and the resolve date', () => {
    // 2026-11-27 → 2026-12-27: Nov has 30 days, so 3 remaining in November plus
    // 27 in December = 30 calendar days.
    expect(settlementDaysEarly(iso(2026, 12, 27), iso(2026, 11, 27))).toBe(30);
  });

  it('treats a settlement on the resolve date as on time', () => {
    expect(settlementDaysEarly(iso(2026, 12, 27), iso(2026, 12, 27))).toBe(0);
    expect(isEarlySettlement(iso(2026, 12, 27), iso(2026, 12, 27))).toBe(false);
  });

  it('treats a late settlement as not early rather than as negative days', () => {
    // Resolved three days after the date it was supposed to be decided.
    expect(settlementDaysEarly(iso(2026, 12, 27), iso(2026, 12, 30))).toBe(0);
    expect(isEarlySettlement(iso(2026, 12, 27), iso(2026, 12, 30))).toBe(false);
  });

  it('needs a resolution before it can be early', () => {
    expect(isEarlySettlement(iso(2026, 12, 27), null)).toBe(false);
  });

  it('counts the days still to go, for deciding whether settling now would be early', () => {
    // From 2026-11-28 to 2026-12-27: 2 days left in November + 27 in December.
    expect(daysBeforeResolve(iso(2026, 12, 27), new Date(2026, 10, 28, 9, 0, 0))).toBe(29);
    // On the day itself: nothing to wait for, so settling now is on time.
    expect(daysBeforeResolve(iso(2026, 12, 27), new Date(2026, 11, 27, 9, 0, 0))).toBe(0);
  });
});

describe('the settled filter', () => {
  it('requires both an outcome and a resolution timestamp', () => {
    expect(isSettled(sample())).toBe(true);
    // Defensive: a resolved status without the timestamp that comes with it is
    // not something the database produces, and must not become a statistics row.
    expect(isSettled(sample({ resolvedAt: null }))).toBe(false);
    expect(isSettled(sample({ outcome: null }))).toBe(false);
    expect(settledSamples([sample(), sample({ outcome: null })])).toHaveLength(1);
  });
});
