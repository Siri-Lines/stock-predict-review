import { beforeAll, describe, expect, it } from 'vitest';

import { getReview, listThesisTrades, listTrades } from '@/lib/db/queries';
import { resolveThesis, submitReview, submitThesis } from '@/lib/db/theses';
import { createTrade } from '@/lib/db/trades';
import type { TradeInput } from '@/lib/domain/schemas';

import { createUser, expectErr, expectOk, thesisInput, type TestUser } from './helpers';

/**
 * Trades are the one write path that does not go through a SECURITY DEFINER
 * function — `trades` and `thesis_trades` are editable by design, so they are
 * protected by RLS policies instead. That makes the *database* the enforcement
 * point for the first time in this codebase, and these tests exist to prove the
 * policies actually hold rather than to re-test the wrapper.
 *
 * The two interesting cases are not the happy paths. They are:
 *   - linking a trade to somebody else's thesis, which must fail *and* leave no
 *     orphan behind (the compensation in `createTrade`);
 *   - deleting somebody else's trade, which RLS answers with "no rows" instead
 *     of an error, so the assertion has to be that the row is still there.
 */

let alice: TestUser;
let bob: TestUser;

beforeAll(async () => {
  [alice, bob] = await Promise.all([createUser('trades-alice'), createUser('trades-bob')]);
});

function tradeInput(overrides: Partial<TradeInput> = {}): TradeInput {
  return {
    assetSymbol: 'BTC',
    side: 'buy',
    quantity: 0.5,
    price: 61_000,
    fees: 12,
    currency: 'USD',
    tradedAt: new Date('2026-03-01T10:00:00Z'),
    ...overrides,
  };
}

describe('createTrade stores a fill on the RLS path', () => {
  it('returns an id and reads back through listTrades', async () => {
    const id = expectOk(await createTrade(alice.db, tradeInput({ broker: 'IBKR' })));

    const trades = expectOk(await listTrades(alice.db));
    const stored = trades.find((trade) => trade.id === id);

    expect(stored).toBeDefined();
    expect(stored?.assetSymbol).toBe('BTC');
    expect(stored?.quantity).toBe(0.5);
    expect(stored?.broker).toBe('IBKR');
    // Unlinked is the normal case, not a missing value.
    expect(stored?.thesisIds).toEqual([]);
  });

  it('rejects a non-positive quantity before reaching the database', async () => {
    const error = expectErr(await createTrade(alice.db, tradeInput({ quantity: 0 })));

    // Zod caught it, so the trades_quantity_check constraint was never asked.
    expect(error.code).toBe('invalid_input');
    expect(error.sqlstate).toBeUndefined();
  });
});

describe('a trade may be linked to a thesis, or not', () => {
  it('links and shows up from both directions', async () => {
    const thesisId = expectOk(await submitThesis(alice.db, thesisInput()));
    const tradeId = expectOk(await createTrade(alice.db, tradeInput({ thesisId })));

    const forThesis = expectOk(await listThesisTrades(alice.db, thesisId));
    expect(forThesis.map((trade) => trade.id)).toContain(tradeId);

    const all = expectOk(await listTrades(alice.db));
    expect(all.find((trade) => trade.id === tradeId)?.thesisIds).toEqual([thesisId]);
  });

  it('keeps an unlinked trade out of every thesis', async () => {
    const thesisId = expectOk(await submitThesis(alice.db, thesisInput()));
    const tradeId = expectOk(await createTrade(alice.db, tradeInput()));

    const forThesis = expectOk(await listThesisTrades(alice.db, thesisId));
    expect(forThesis.map((trade) => trade.id)).not.toContain(tradeId);
  });
});

describe('RLS on the trade tables', () => {
  it('refuses to link a trade to another user thesis, and leaves no orphan', async () => {
    const aliceThesis = expectOk(await submitThesis(alice.db, thesisInput()));

    const before = expectOk(await listTrades(bob.db)).length;
    const error = expectErr(await createTrade(bob.db, tradeInput({ thesisId: aliceThesis })));

    /**
     * 42501 here is the `WITH CHECK` of `thesis_trades_own`, whose `exists`
     * subquery runs as Bob and is therefore subject to `theses_select_own` —
     * see design-notes §4. It reads as a privilege error and is really "Bob
     * cannot see the thesis he is trying to attach to".
     */
    expect(error.code).toBe('forbidden');
    expect(error.sqlstate).toBe('42501');

    // The compensation ran: the trades insert had already succeeded by the time
    // the link failed, so a retry must not find a duplicate half-record.
    expect(expectOk(await listTrades(bob.db))).toHaveLength(before);
  });

  it('will not let one user delete another user trade', async () => {
    const tradeId = expectOk(await createTrade(alice.db, tradeInput()));

    // RLS filters the row out of the DELETE's scope, so this succeeds while
    // removing nothing — the silent shape of a refusal, which is why the
    // assertion has to be about the row still existing.
    const { error } = await bob.db.from('trades').delete().eq('id', tradeId);
    expect(error).toBeNull();

    const aliceTrades = expectOk(await listTrades(alice.db));
    expect(aliceTrades.map((trade) => trade.id)).toContain(tradeId);
  });

  it('hides one user trades from another', async () => {
    const aliceTrade = expectOk(await createTrade(alice.db, tradeInput()));

    const bobTrades = expectOk(await listTrades(bob.db));
    expect(bobTrades.map((trade) => trade.id)).not.toContain(aliceTrade);

    // And Alice's own read does contain it — otherwise the assertion above
    // would pass just as well on a broken read path.
    expect(expectOk(await listTrades(alice.db)).map((trade) => trade.id)).toContain(aliceTrade);
  });
});

describe('a review distinguishes "not applicable" from zero', () => {
  it('reports no review as null rather than as an error', async () => {
    const thesisId = expectOk(await submitThesis(alice.db, thesisInput()));

    // "this thesis has not been reviewed" is an answer, not a failure.
    expect(expectOk(await getReview(alice.db, thesisId))).toBeNull();
  });

  it('stores absent dimensions as null, and a scored 0 as 0', async () => {
    const thesisId = expectOk(await submitThesis(alice.db, thesisInput()));
    expectOk(await resolveThesis(alice.db, { thesisId, outcome: true }));

    expectOk(
      await submitReview(alice.db, {
        thesisId,
        thesisRegret: 8,
        // A real zero — "I have no regret about timing at all". This is the
        // value the form would have written for every skipped row if the
        // default had been 0 instead of "不适用".
        timingRegret: 0,
      }),
    );

    const review = expectOk(await getReview(alice.db, thesisId));
    expect(review).not.toBeNull();

    expect(review?.scores.thesisRegret).toBe(8);
    expect(review?.scores.timingRegret).toBe(0);
    // The three that were never touched stay null, and are not 0.
    expect(review?.scores.positionRegret).toBeNull();
    expect(review?.scores.executionRegret).toBeNull();
    expect(review?.scores.opportunityRegret).toBeNull();
  });
});
