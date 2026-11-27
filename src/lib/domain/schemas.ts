import { z } from 'zod';

import { DIRECTIONS, LIMITS, MARKETS, TRADE_SIDES } from './limits';

/**
 * Zod schemas for every write path.
 *
 * Deliberately mirrors the SQL constraints and nothing more: there is no `.max()`
 * on free text because the database has no length limit on it. A constraint that
 * exists in one layer and not the other is how "validated" becomes a lie.
 *
 * The one constraint that cannot be pure is `resolve_at > submitted_at`: the
 * database compares against its own `now()` at insert time, so the schema takes
 * an injectable clock and unit tests pin it.
 */

const notBlank = (field: string) =>
  z
    .string()
    .trim()
    .min(1, `${field} is required`)
    .describe(`check (length(trim(${field})) > 0)`);

const regretScore = (field: string) =>
  z
    .number()
    .int()
    .min(LIMITS.regret.min)
    .max(LIMITS.regret.max)
    .describe(`${field}: check between ${LIMITS.regret.min} and ${LIMITS.regret.max}`);

/**
 * `z.guid()` rather than `z.uuid()`: zod 4's `uuid()` enforces the RFC 4122
 * version and variant bits, while Postgres's `uuid` type accepts any
 * 8-4-4-4-12 hex string. Using the stricter check would make the schema reject
 * values the database accepts — the mirror-image of the bug this file exists to
 * avoid.
 */
export const thesisIdSchema = z.guid('must be a UUID');

export function makeSubmitThesisSchema(now: () => Date = () => new Date()) {
  return z
    .object({
      assetSymbol: notBlank('asset_symbol'),
      market: z.enum(MARKETS),
      claim: notBlank('claim'),
      probability: z
        .number()
        .int()
        .min(LIMITS.probability.min)
        .max(LIMITS.probability.max),
      resolveAt: z.coerce.date(),
      thesisText: notBlank('thesis_text'),
      direction: z.enum(DIRECTIONS).nullish(),
      bullCase: z.string().nullish(),
      bearCase: z.string().nullish(),
      /** App-level: the column is jsonb, the domain is a list of conditions. */
      invalidationConditions: z.array(z.string()).optional(),
      targetPrice: z.number().min(LIMITS.price.min).nullish(),
      targetCurrency: z.string().nullish(),
      initialPrice: z.number().min(LIMITS.price.min).nullish(),
      initialPriceSource: z.string().nullish(),
      initialPriceAt: z.coerce.date().nullish(),
    })
    .refine((v) => v.resolveAt.getTime() > now().getTime(), {
      path: ['resolveAt'],
      message: 'resolve_at must be in the future (check resolve_after_submit)',
    });
}

export const submitThesisSchema = makeSubmitThesisSchema();
export type SubmitThesisInput = z.input<typeof submitThesisSchema>;

export const appendUpdateSchema = z.object({
  thesisId: thesisIdSchema,
  updateText: notBlank('update_text'),
  newProbability: z
    .number()
    .int()
    .min(LIMITS.probability.min)
    .max(LIMITS.probability.max)
    .nullish(),
  reason: z.string().nullish(),
});
export type AppendUpdateInput = z.input<typeof appendUpdateSchema>;

export const resolveThesisSchema = z.object({
  thesisId: thesisIdSchema,
  outcome: z.boolean(),
  resolutionPrice: z.number().min(LIMITS.price.min).nullish(),
  note: z.string().nullish(),
});
export type ResolveThesisInput = z.input<typeof resolveThesisSchema>;

export const cancelThesisSchema = z.object({
  thesisId: thesisIdSchema,
  reason: z.string().nullish(),
});
export type CancelThesisInput = z.input<typeof cancelThesisSchema>;

export const submitReviewSchema = z.object({
  thesisId: thesisIdSchema,
  thesisRegret: regretScore('thesis_regret').nullish(),
  timingRegret: regretScore('timing_regret').nullish(),
  positionRegret: regretScore('position_regret').nullish(),
  executionRegret: regretScore('execution_regret').nullish(),
  opportunityRegret: regretScore('opportunity_regret').nullish(),
  mainReason: z.string().nullish(),
  lesson: z.string().nullish(),
  redoPlan: z.string().nullish(),
});
export type SubmitReviewInput = z.input<typeof submitReviewSchema>;

/**
 * Trades are the one table the app writes to directly (they are editable and
 * carry no immutability claim), so this schema is the only thing standing
 * between a form and a CHECK constraint. It mirrors `trades` exactly: quantity
 * is strictly positive, price and fees are non-negative, and nothing about
 * length is capped because the columns are not.
 */
export const tradeSchema = z.object({
  assetSymbol: notBlank('asset_symbol'),
  side: z.enum(TRADE_SIDES),
  quantity: z.number().gt(LIMITS.quantity.exclusiveMin, 'quantity must be > 0'),
  price: z.number().min(LIMITS.price.min),
  fees: z.number().min(0),
  currency: notBlank('currency'),
  tradedAt: z.coerce.date(),
  broker: z.string().nullish(),
  notes: z.string().nullish(),
  /** Optional: a trade may be recorded before or without a thesis. */
  thesisId: thesisIdSchema.nullish(),
});
export type TradeInput = z.input<typeof tradeSchema>;
