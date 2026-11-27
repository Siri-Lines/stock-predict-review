import { describe, expect, it } from 'vitest';

import { LIMITS, MARKETS, REGRET_COLUMNS, REGRET_FIELDS } from '@/lib/domain/limits';
import {
  appendUpdateSchema,
  makeSubmitThesisSchema,
  resolveThesisSchema,
  submitReviewSchema,
  submitThesisSchema,
  tradeSchema,
} from '@/lib/domain/schemas';

const NOW = new Date('2026-11-26T12:00:00.000Z');
const inDays = (n: number) => new Date(NOW.getTime() + n * 86_400_000);

const validThesis = {
  assetSymbol: 'BTC',
  market: 'CRYPTO',
  claim: 'BTC closes above 80000 USD at the resolve date',
  probability: 65,
  resolveAt: inDays(30),
  thesisText: 'demo',
} as const;

const schema = makeSubmitThesisSchema(() => NOW);

describe('submitThesis schema', () => {
  it('accepts a minimal valid thesis', () => {
    expect(schema.safeParse(validThesis).success).toBe(true);
  });

  it('coerces an ISO string into a Date for resolveAt', () => {
    const parsed = schema.safeParse({ ...validThesis, resolveAt: inDays(30).toISOString() });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.resolveAt).toBeInstanceOf(Date);
  });

  describe('probability boundaries (theses.probability between 1 and 99)', () => {
    it.each([
      [LIMITS.probability.min, true],
      [LIMITS.probability.max, true],
      [LIMITS.probability.min - 1, false],
      [LIMITS.probability.max + 1, false],
    ])('probability %i → accepted=%s', (probability, accepted) => {
      expect(schema.safeParse({ ...validThesis, probability }).success).toBe(accepted);
    });

    it('rejects a non-integer probability', () => {
      expect(schema.safeParse({ ...validThesis, probability: 65.5 }).success).toBe(false);
    });
  });

  it('rejects an unknown market', () => {
    expect(schema.safeParse({ ...validThesis, market: 'FX' }).success).toBe(false);
  });

  it.each(MARKETS)('accepts the %s market', (market) => {
    expect(schema.safeParse({ ...validThesis, market }).success).toBe(true);
  });

  it('rejects blank text after trimming, mirroring length(trim(x)) > 0', () => {
    expect(schema.safeParse({ ...validThesis, claim: '   ' }).success).toBe(false);
    expect(schema.safeParse({ ...validThesis, thesisText: '' }).success).toBe(false);
    expect(schema.safeParse({ ...validThesis, assetSymbol: ' ' }).success).toBe(false);
  });

  it('imposes no maximum length, because the column has none', () => {
    const long = 'x'.repeat(20_000);
    expect(schema.safeParse({ ...validThesis, thesisText: long }).success).toBe(true);
  });

  describe('resolve_at must be in the future (check resolve_after_submit)', () => {
    it('rejects a past date', () => {
      expect(schema.safeParse({ ...validThesis, resolveAt: inDays(-1) }).success).toBe(false);
    });

    it('rejects exactly now', () => {
      expect(schema.safeParse({ ...validThesis, resolveAt: NOW }).success).toBe(false);
    });

    it('uses the injected clock rather than the wall clock', () => {
      // One millisecond in the future relative to the injected clock.
      const justAfter = new Date(NOW.getTime() + 1);
      expect(schema.safeParse({ ...validThesis, resolveAt: justAfter }).success).toBe(true);
    });
  });

  it('accepts a nullable direction and rejects an unknown one', () => {
    expect(schema.safeParse({ ...validThesis, direction: null }).success).toBe(true);
    expect(schema.safeParse({ ...validThesis, direction: 'moon' }).success).toBe(false);
  });
});

describe('submitReview schema', () => {
  const base = { thesisId: '11111111-1111-1111-1111-111111111111' };

  it.each([
    [LIMITS.regret.min, true],
    [LIMITS.regret.max, true],
    [LIMITS.regret.min - 1, false],
    [LIMITS.regret.max + 1, false],
  ])('regret %i → accepted=%s', (value, accepted) => {
    expect(submitReviewSchema.safeParse({ ...base, thesisRegret: value }).success).toBe(accepted);
  });

  it('treats every regret dimension as optional (nullish means not applicable)', () => {
    expect(submitReviewSchema.safeParse(base).success).toBe(true);
    expect(submitReviewSchema.safeParse({ ...base, lesson: null }).success).toBe(true);
  });

  it('rejects a non-UUID thesis id', () => {
    expect(submitReviewSchema.safeParse({ thesisId: 'nope' }).success).toBe(false);
  });

  it('applies the same regret range to every dimension', () => {
    const fields = [
      'thesisRegret',
      'timingRegret',
      'positionRegret',
      'executionRegret',
      'opportunityRegret',
    ] as const;

    for (const field of fields) {
      expect(submitReviewSchema.safeParse({ ...base, [field]: 11 }).success).toBe(false);
      expect(submitReviewSchema.safeParse({ ...base, [field]: 10 }).success).toBe(true);
    }
  });
});

describe('other write schemas', () => {
  it('requires a non-blank update text', () => {
    const thesisId = '11111111-1111-1111-1111-111111111111';
    expect(appendUpdateSchema.safeParse({ thesisId, updateText: 'ok' }).success).toBe(true);
    expect(appendUpdateSchema.safeParse({ thesisId, updateText: '  ' }).success).toBe(false);
  });

  it('requires an explicit outcome on resolve', () => {
    const thesisId = '11111111-1111-1111-1111-111111111111';
    expect(resolveThesisSchema.safeParse({ thesisId, outcome: true }).success).toBe(true);
    expect(resolveThesisSchema.safeParse({ thesisId }).success).toBe(false);
  });

  it('rejects a negative price', () => {
    const thesisId = '11111111-1111-1111-1111-111111111111';
    expect(
      resolveThesisSchema.safeParse({ thesisId, outcome: true, resolutionPrice: -1 }).success,
    ).toBe(false);
  });

  it('exposes the same schema the DAL validates with', () => {
    // If these ever diverge, the browser would accept what the server rejects.
    expect(submitThesisSchema.safeParse(validThesis).success).toBe(true);
  });
});

describe('trade schema', () => {
  const base = {
    assetSymbol: 'BTC',
    side: 'buy' as const,
    quantity: 0.5,
    price: 71200,
    fees: 0,
    currency: 'USD',
    tradedAt: '2026-11-26T10:00:00.000Z',
  };

  it('accepts a minimal fill', () => {
    expect(tradeSchema.safeParse(base).success).toBe(true);
  });

  it('accepts a fill with no thesis link', () => {
    expect(tradeSchema.safeParse({ ...base, thesisId: null }).success).toBe(true);
  });

  it('rejects a thesis link that is not a uuid', () => {
    expect(tradeSchema.safeParse({ ...base, thesisId: 'not-a-uuid' }).success).toBe(false);
  });

  describe('quantity boundaries (trades.quantity > 0, exclusive)', () => {
    it.each([
      [0, false],
      [-1, false],
      [0.0001, true],
    ])('quantity %s accepted: %s', (quantity, expected) => {
      expect(tradeSchema.safeParse({ ...base, quantity }).success).toBe(expected);
    });
  });

  describe('price and fees boundaries (>= 0)', () => {
    it.each([0, 1.5])('price %s accepted', (price) => {
      expect(tradeSchema.safeParse({ ...base, price }).success).toBe(true);
    });

    it('rejects a negative price', () => {
      expect(tradeSchema.safeParse({ ...base, price: -1 }).success).toBe(false);
    });

    it('rejects negative fees', () => {
      expect(tradeSchema.safeParse({ ...base, fees: -0.01 }).success).toBe(false);
    });
  });

  it('rejects a side outside the CHECK set', () => {
    expect(tradeSchema.safeParse({ ...base, side: 'hold' }).success).toBe(false);
  });

  it('rejects NaN, which a missing price would otherwise become', () => {
    expect(tradeSchema.safeParse({ ...base, price: Number.NaN }).success).toBe(false);
  });
});

describe('review schema', () => {
  const thesisId = '11111111-1111-1111-1111-111111111111';

  it('accepts all five dimensions as null, which is "not applicable"', () => {
    expect(
      submitReviewSchema.safeParse({
        thesisId,
        thesisRegret: null,
        timingRegret: null,
        positionRegret: null,
        executionRegret: null,
        opportunityRegret: null,
      }).success,
    ).toBe(true);
  });

  it('distinguishes 0 from null rather than collapsing them', () => {
    const parsed = submitReviewSchema.safeParse({ thesisId, thesisRegret: 0 });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.thesisRegret).toBe(0);

    const omitted = submitReviewSchema.safeParse({ thesisId });
    if (omitted.success) expect(omitted.data.thesisRegret ?? null).toBeNull();
  });

  it('enforces the 0..10 boundary on every dimension', () => {
    expect(submitReviewSchema.safeParse({ thesisId, timingRegret: LIMITS.regret.min }).success).toBe(
      true,
    );
    expect(submitReviewSchema.safeParse({ thesisId, timingRegret: LIMITS.regret.max }).success).toBe(
      true,
    );
    expect(submitReviewSchema.safeParse({ thesisId, timingRegret: 11 }).success).toBe(false);
    expect(submitReviewSchema.safeParse({ thesisId, timingRegret: -1 }).success).toBe(false);
  });
});

describe('regret dimensions', () => {
  it('keeps the field list and the column map in step', () => {
    // Five dimensions, five columns, no key in one and not the other.
    expect(REGRET_FIELDS).toHaveLength(5);
    expect(Object.keys(REGRET_COLUMNS).sort()).toEqual([...REGRET_FIELDS].sort());
    for (const field of REGRET_FIELDS) {
      expect(REGRET_COLUMNS[field]).toMatch(/_(regret)$/);
    }
  });

  it('names the columns exactly as the migration does', () => {
    expect(REGRET_COLUMNS.thesisRegret).toBe('thesis_regret');
    expect(REGRET_COLUMNS.opportunityRegret).toBe('opportunity_regret');
  });
});
