import { beforeAll, describe, expect, it } from 'vitest';

import { LIMITS } from '@/lib/domain/limits';
import { makeSubmitThesisSchema, submitReviewSchema } from '@/lib/domain/schemas';
import { toDomainError } from '@/lib/db/errors';
import { resolveThesis, submitThesis } from '@/lib/db/theses';

import { createUser, expectOk, thesisInput, type TestUser } from './helpers';

/**
 * Do the Zod bounds and the SQL CHECK constraints actually agree?
 *
 * The constants in src/lib/domain/limits.ts are the single source of truth for
 * both layers. This test does not read the DDL — it pushes each boundary value
 * through the real database and compares the verdict with the schema's verdict.
 *
 * If someone widens `probability` in a new migration but forgets limits.ts (or
 * the reverse), one of these rows disagrees and the suite fails. That is what
 * "shared constant" means in practice.
 */

const schema = makeSubmitThesisSchema();

let user: TestUser;

beforeAll(async () => {
  user = await createUser('limits');
});

async function dbAcceptsThesis(probability: number): Promise<boolean> {
  const { error } = await user.db.rpc('submit_thesis', {
    p_asset_symbol: 'BTC',
    p_market: 'CRYPTO',
    p_claim: `boundary probe probability=${probability}`,
    p_probability: probability,
    p_resolve_at: new Date(Date.now() + 86_400_000).toISOString(),
    p_thesis_text: 'boundary probe',
  });

  if (!error) return true;
  const domain = toDomainError(error);
  if (domain.sqlstate === '23514') return false;
  throw new Error(
    `unexpected error probing probability=${probability}: ${domain.sqlstate} ${domain.message}`,
  );
}

async function dbAcceptsRegret(thesisId: string, regret: number): Promise<boolean> {
  const { error } = await user.db.rpc('submit_review', {
    p_thesis_id: thesisId,
    p_thesis_regret: regret,
  });

  if (!error) return true;
  const domain = toDomainError(error);
  if (domain.sqlstate === '23514') return false;
  throw new Error(
    `unexpected error probing regret=${regret}: ${domain.sqlstate} ${domain.message}`,
  );
}

async function freshResolvedThesis(): Promise<string> {
  const id = expectOk(await submitThesis(user.db, thesisInput()));
  expectOk(await resolveThesis(user.db, { thesisId: id, outcome: true }));
  return id;
}

describe('probability bounds agree across Zod and the CHECK constraint', () => {
  const { min, max } = LIMITS.probability;

  it.each([min - 1, min, max, max + 1])('probability %i', async (value) => {
    const zodAccepts = schema.safeParse(thesisInput({ probability: value })).success;
    const dbAccepts = await dbAcceptsThesis(value);

    expect(dbAccepts).toBe(zodAccepts);
    // And the shared boundary is the one we think it is.
    expect(zodAccepts).toBe(value >= min && value <= max);
  });

  it('holds for a mid-range value too', async () => {
    const value = Math.floor((min + max) / 2);
    expect(schema.safeParse(thesisInput({ probability: value })).success).toBe(true);
    expect(await dbAcceptsThesis(value)).toBe(true);
  });
});

describe('regret bounds agree across Zod and the CHECK constraint', () => {
  const { min, max } = LIMITS.regret;

  it.each([min - 1, max + 1])('rejecting regret %i agrees with Zod', async (value) => {
    const thesisId = await freshResolvedThesis();

    const zodAccepts = submitReviewSchema.safeParse({ thesisId, thesisRegret: value }).success;
    const dbAccepts = await dbAcceptsRegret(thesisId, value);

    expect(dbAccepts).toBe(zodAccepts);
    expect(dbAccepts).toBe(false);
  });

  it.each([min, max])('accepting regret %i agrees with Zod', async (value) => {
    const thesisId = await freshResolvedThesis();

    const zodAccepts = submitReviewSchema.safeParse({ thesisId, thesisRegret: value }).success;
    const dbAccepts = await dbAcceptsRegret(thesisId, value);

    expect(dbAccepts).toBe(zodAccepts);
    expect(dbAccepts).toBe(true);
  });
});
