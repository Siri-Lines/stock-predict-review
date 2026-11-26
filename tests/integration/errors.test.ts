import { beforeAll, describe, expect, it } from 'vitest';

import { appendUpdate, resolveThesis, submitThesis } from '@/lib/db/theses';
import { toDomainError } from '@/lib/db/errors';

import {
  createAnonClient,
  createSublessAuthenticatedClient,
  createUser,
  expectErr,
  expectOk,
  thesisInput,
  type TestUser,
} from './helpers';

/**
 * One real database error per SQLSTATE.
 *
 * The unit suite proves the mapping table; this suite proves the mapping is
 * actually fed the errors it claims to handle — that PostgREST really reports
 * a plpgsql `raise` as `{ code: '55000' }` and not as a wrapped 400 with a prose
 * message, for instance.
 *
 * Two of the six cannot be reached through the data access layer, by design, and
 * are produced directly:
 *   23514 — Zod rejects an out-of-range probability before the database sees it,
 *           so the raw RPC is called to prove the CHECK constraint still bites.
 *   23505 — no write function can create a duplicate; the constraint only fires
 *           for a direct table write, so the test writes the table.
 */

let user: TestUser;

beforeAll(async () => {
  user = await createUser('errors');
});

describe('SQLSTATE 28000 — unauthenticated', () => {
  it('is raised when role is authenticated but auth.uid() is null', async () => {
    const subless = createSublessAuthenticatedClient();

    const error = expectErr(await submitThesis(subless, thesisInput()));

    expect(error.code).toBe('unauthenticated');
    expect(error.sqlstate).toBe('28000');
  });
});

describe('SQLSTATE 42501 — forbidden', () => {
  it('is raised for the anon role, which has no EXECUTE grant', async () => {
    const anon = createAnonClient();

    const error = expectErr(await submitThesis(anon, thesisInput()));

    // Worth noting: an unauthenticated request never reaches the 28000 branch,
    // because the grant is revoked before the function body runs.
    expect(error.code).toBe('forbidden');
    expect(error.sqlstate).toBe('42501');
  });
});

describe('SQLSTATE P0002 — not_found', () => {
  it('is raised for an unknown thesis id', async () => {
    const error = expectErr(
      await appendUpdate(user.db, {
        thesisId: '00000000-0000-4000-8000-000000000000',
        updateText: 'nope',
      }),
    );

    expect(error.code).toBe('not_found');
    expect(error.sqlstate).toBe('P0002');
  });
});

describe('SQLSTATE 55000 — invalid_transition', () => {
  it('is raised when resolving an already-resolved thesis', async () => {
    const id = expectOk(await submitThesis(user.db, thesisInput()));
    expectOk(await resolveThesis(user.db, { thesisId: id, outcome: true }));

    const error = expectErr(await resolveThesis(user.db, { thesisId: id, outcome: true }));

    expect(error.code).toBe('invalid_transition');
    expect(error.sqlstate).toBe('55000');
  });
});

describe('SQLSTATE 23514 — validation_failed', () => {
  it('is raised by the CHECK constraint when the layer above is bypassed', async () => {
    const { error } = await user.db.rpc('submit_thesis', {
      p_asset_symbol: 'BTC',
      p_market: 'CRYPTO',
      p_claim: 'out of range probability',
      p_probability: 100, // Zod would have rejected this
      p_resolve_at: new Date(Date.now() + 86_400_000).toISOString(),
      p_thesis_text: 'bypassing the data access layer on purpose',
    });

    expect(error).not.toBeNull();
    expect(toDomainError(error).code).toBe('validation_failed');
    expect(toDomainError(error).sqlstate).toBe('23514');
  });
});

describe('SQLSTATE 23505 — already_exists', () => {
  it('is raised by the composite primary key on thesis_trades', async () => {
    const thesisId = expectOk(await submitThesis(user.db, thesisInput()));

    const { data: trade, error: tradeError } = await user.db
      .from('trades')
      .insert({
        asset_symbol: 'ETH',
        side: 'buy',
        quantity: 1,
        price: 3000,
        currency: 'USD',
        traded_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    expect(tradeError).toBeNull();
    expect(trade).not.toBeNull();

    const link = { thesis_id: thesisId, trade_id: trade!.id };

    const first = await user.db.from('thesis_trades').insert(link);
    expect(first.error).toBeNull();

    const second = await user.db.from('thesis_trades').insert(link);

    expect(second.error).not.toBeNull();
    expect(toDomainError(second.error).code).toBe('already_exists');
    expect(toDomainError(second.error).sqlstate).toBe('23505');
  });
});
