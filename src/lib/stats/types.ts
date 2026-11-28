import type { RegretField, ThesisStatus } from '@/lib/domain/limits';

/**
 * The shape the analysis is computed over, and the numbers it is judged by.
 *
 * Deliberately decoupled from the database row types: `metrics.ts` is pure and
 * has no idea what PostgREST returned. That is what makes the arithmetic
 * testable against hand-written fixtures instead of against whatever the
 * database happened to contain on the day.
 *
 * Every probability here is a whole percent, 1–99, the same unit the form
 * collects and the column stores. The conversion to 0–1 happens once, inside
 * `brierScore`, and nowhere else — a second conversion elsewhere is how a score
 * silently becomes 100× too big.
 */

/** One thesis, as far as the analysis is concerned. */
export interface ThesisSample {
  market: string;
  /** ISO timestamp. */
  submittedAt: string;
  resolveAt: string;
  /** ISO timestamp, or null while the thesis is open. */
  resolvedAt: string | null;
  /** The probability frozen at submission, 1–99. */
  initialProbability: number;
  /** The last updated probability, or the initial one if never updated. */
  currentProbability: number;
  /** `true` = the claim came true. `null` while unsettled or cancelled. */
  outcome: boolean | null;
  status: ThesisStatus;
}

/**
 * The score of always saying 50%.
 *
 * Both outcomes cost the same: (0.5 − 1)² = (0.5 − 0)² = 0.25. It is the number
 * a forecast has to beat to be worth anything, and it is shown next to every
 * Brier score for that reason — a bare 0.21 means nothing without it.
 */
export const BRIER_BASELINE = 0.25;

/**
 * Below this many settled theses, the page shows the numbers and refuses to
 * draw a conclusion from them.
 *
 * Twenty is not statistics, it is a floor: below it, a single outcome moves the
 * Brier score by more than the gap between a good forecaster and a coin.
 */
export const MIN_SETTLED_FOR_CONCLUSION = 20;

/** Below this many in a bucket, that bucket is shown but not concluded from. */
export const MIN_BUCKET_FOR_CONCLUSION = 5;

/** Deciles: 1–9, 10–19, … 90–99. */
export const CALIBRATION_BUCKET_SIZE = 10;

/** A number that may not exist. `null` rather than 0: an empty average is not zero. */
export interface Score {
  n: number;
  value: number | null;
}

export interface CalibrationBucket {
  /** 0–9. */
  index: number;
  /** Inclusive lower bound in percent. */
  lower: number;
  /** Exclusive upper bound in percent. */
  upper: number;
  n: number;
  /** Mean of the probabilities in this bucket, in percent. Null when empty. */
  meanPredicted: number | null;
  /** Share of the theses in this bucket that came true, in percent. Null when empty. */
  observed: number | null;
  /** True when n is too small to say anything about the bucket. */
  weak: boolean;
}

export interface RegretAverage {
  field: RegretField;
  /** How many reviews scored this dimension. Nulls are excluded, not counted. */
  n: number;
  value: number | null;
}

export interface GroupSummary {
  key: string;
  n: number;
  brier: Score;
}

export interface ActivitySummary {
  total: number;
  /** Settled, whether or not it has been reviewed. */
  settled: number;
  cancelled: number;
  /** A subset of `settled`: settled before the resolve date. Not additive. */
  earlySettled: number;
  /** Past the resolve date with no resolution event. */
  overdue: number;
  active: number;
}
