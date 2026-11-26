import { describe, expect, it } from 'vitest';

import { LIMITS, MARKETS } from '@/lib/domain/limits';
import {
  appendUpdateSchema,
  makeSubmitThesisSchema,
  resolveThesisSchema,
  submitReviewSchema,
  submitThesisSchema,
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
