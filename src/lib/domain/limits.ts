/**
 * Single source of truth for every bounded value and every closed set that the
 * database also enforces.
 *
 * The rule: if the SQL has a CHECK constraint over a range or a set, the numbers
 * and members live here, Zod derives from here, and
 * `tests/integration/limits.test.ts` proves the two agree by pushing boundary
 * values through the real database and comparing verdicts.
 *
 * If you change a number here without changing the migration, that test fails.
 * That is the point.
 */

export const LIMITS = {
  /** theses.probability: check (probability between 1 and 99) */
  probability: { min: 1, max: 99 },
  /** reviews.*_regret: check (x between 0 and 10), all five dimensions */
  regret: { min: 0, max: 10 },
  /** trades.quantity: check (quantity > 0) — exclusive lower bound */
  quantity: { exclusiveMin: 0 },
  /** trades.price / trades.fees: check (price >= 0), check (fees >= 0) */
  price: { min: 0 },
} as const;

/** theses.market: check (market in ('US','CN','CRYPTO','OTHER')) */
export const MARKETS = ['US', 'CN', 'CRYPTO', 'OTHER'] as const;
export type Market = (typeof MARKETS)[number];

/** theses.direction: check (direction in ('bullish','bearish','neutral')) — nullable */
export const DIRECTIONS = ['bullish', 'bearish', 'neutral'] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** thesis_events.event_type: check (event_type in (...)) */
export const EVENT_TYPES = [
  'created',
  'updated',
  'evidence_added',
  'resolved',
  'cancelled',
  'reviewed',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** trades.side: check (side in ('buy','sell','short','cover')) */
export const TRADE_SIDES = ['buy', 'sell', 'short', 'cover'] as const;
export type TradeSide = (typeof TRADE_SIDES)[number];
