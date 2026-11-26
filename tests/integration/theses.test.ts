import { beforeAll, describe, expect, it } from 'vitest';

import {
  appendUpdate,
  cancelThesis,
  resolveThesis,
  submitReview,
  submitThesis,
  verifyThesis,
} from '@/lib/db/theses';

import {
  createUser,
  expectErr,
  expectOk,
  randomId,
  thesisInput,
  type TestUser,
} from './helpers';

/**
 * The data access layer against a real local Supabase.
 *
 * These tests deliberately go through the six wrappers rather than calling
 * `.rpc()` themselves — what is under test is the wrapper contract: input
 * validated, errors mapped to domain codes, nothing thrown.
 */

let alice: TestUser;
let bob: TestUser;

beforeAll(async () => {
  [alice, bob] = await Promise.all([createUser('alice'), createUser('bob')]);
});

describe('submitThesis', () => {
  it('returns a thesis id and stores the row', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));

    const { data, error } = await alice.db
      .from('theses')
      .select('id, user_id, probability')
      .eq('id', id)
      .single();

    expect(error).toBeNull();
    expect(data?.user_id).toBe(alice.userId);
    expect(data?.probability).toBe(60);
  });

  it('rejects input before reaching the database', async () => {
    const error = expectErr(await submitThesis(alice.db, thesisInput({ probability: 100 })));
    // Zod caught it, so no SQLSTATE was involved.
    expect(error.code).toBe('invalid_input');
    expect(error.sqlstate).toBeUndefined();
  });
});

describe('verifyThesis', () => {
  it('recomputes the hash and agrees with the stored one', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));

    const verification = expectOk(await verifyThesis(alice.db, id));
    expect(verification.isValid).toBe(true);
    expect(verification.storedHash).toBe(verification.recomputedHash);
    expect(verification.storedHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('stays valid after events and a review', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));
    expectOk(await appendUpdate(alice.db, { thesisId: id, updateText: 'more info', newProbability: 55 }));
    expectOk(await resolveThesis(alice.db, { thesisId: id, outcome: true, resolutionPrice: 4200 }));
    expectOk(await submitReview(alice.db, { thesisId: id, thesisRegret: 4 }));

    expect(expectOk(await verifyThesis(alice.db, id)).isValid).toBe(true);
  });
});

describe('thesis lifecycle through the view', () => {
  it('derives active → resolved → reviewed from the event log', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));

    const statusOf = async () => {
      const { data } = await alice.db
        .from('thesis_current')
        .select('status, current_probability, initial_probability')
        .eq('id', id)
        .single();
      return data;
    };

    expect((await statusOf())?.status).toBe('active');

    expectOk(await appendUpdate(alice.db, { thesisId: id, updateText: 'u1', newProbability: 70 }));
    const afterUpdate = await statusOf();
    expect(afterUpdate?.status).toBe('active');
    expect(afterUpdate?.current_probability).toBe(70);
    // The frozen original never moves.
    expect(afterUpdate?.initial_probability).toBe(60);

    expectOk(await resolveThesis(alice.db, { thesisId: id, outcome: false }));
    expect((await statusOf())?.status).toBe('resolved');

    expectOk(await submitReview(alice.db, { thesisId: id, timingRegret: 2 }));
    expect((await statusOf())?.status).toBe('reviewed');
  });

  it('appends one event per write instead of mutating the thesis', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));
    expectOk(await appendUpdate(alice.db, { thesisId: id, updateText: 'only update' }));

    const { count } = await alice.db
      .from('thesis_events')
      .select('id', { count: 'exact', head: true })
      .eq('thesis_id', id);

    // created + updated
    expect(count).toBe(2);
  });
});

describe('lifecycle refusals map to invalid_transition', () => {
  it('refuses an update after resolution', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));
    expectOk(await resolveThesis(alice.db, { thesisId: id, outcome: true }));

    const error = expectErr(await appendUpdate(alice.db, { thesisId: id, updateText: 'late' }));
    expect(error.code).toBe('invalid_transition');
    expect(error.sqlstate).toBe('55000');
  });

  it('refuses a second resolution', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));
    expectOk(await resolveThesis(alice.db, { thesisId: id, outcome: true }));

    const error = expectErr(await resolveThesis(alice.db, { thesisId: id, outcome: false }));
    expect(error.code).toBe('invalid_transition');
  });

  it('refuses a review before resolution', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));

    const error = expectErr(await submitReview(alice.db, { thesisId: id, thesisRegret: 3 }));
    expect(error.code).toBe('invalid_transition');
    expect(error.sqlstate).toBe('55000');
  });

  it('refuses a second review after one exists', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));
    expectOk(await resolveThesis(alice.db, { thesisId: id, outcome: true }));
    expectOk(await submitReview(alice.db, { thesisId: id, thesisRegret: 3 }));

    // Rejected by the status guard (reviewed ≠ resolved), not by the unique index.
    const error = expectErr(await submitReview(alice.db, { thesisId: id, thesisRegret: 1 }));
    expect(error.code).toBe('invalid_transition');
  });

  it('refuses an update after cancellation', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));
    expectOk(await cancelThesis(alice.db, { thesisId: id, reason: 'changed mind' }));

    const error = expectErr(await appendUpdate(alice.db, { thesisId: id, updateText: 'x' }));
    expect(error.code).toBe('invalid_transition');
  });
});

describe('unknown theses map to not_found', () => {
  it('refuses to append to an id that does not exist', async () => {
    const error = expectErr(
      await appendUpdate(alice.db, { thesisId: randomId(), updateText: 'ghost' }),
    );
    expect(error.code).toBe('not_found');
    expect(error.sqlstate).toBe('P0002');
  });
});

describe('RLS isolation between two real users', () => {
  it('hides one user rows from another', async () => {
    expectOk(await submitThesis(alice.db, thesisInput()));

    const { data, error } = await bob.db.from('theses').select('id');
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('hides the derived view too, not just the base table', async () => {
    const { data, error } = await bob.db.from('thesis_current').select('id');
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('refuses cross-user verification with not_found rather than forbidden', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));

    const error = expectErr(await verifyThesis(bob.db, id));
    // The function filters on user_id, so Bob's probe looks like a miss. That is
    // intentional: a 42501 here would confirm the id exists.
    expect(error.code).toBe('not_found');
  });

  it('does not let one user append to another thesis', async () => {
    const id = expectOk(await submitThesis(alice.db, thesisInput()));

    const error = expectErr(await appendUpdate(bob.db, { thesisId: id, updateText: 'hijack' }));
    expect(error.code).toBe('not_found');
  });
});
