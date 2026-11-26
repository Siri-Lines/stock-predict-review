import { describe, expect, it } from 'vitest';

import { mapSqlState, toDomainError, type DomainErrorCode } from '@/lib/db/errors';

/**
 * Every SQLSTATE the database raises deliberately, mapped to the domain code the
 * UI branches on. These payloads mimic PostgREST's error shape exactly — the
 * integration suite repeats the same six against real errors, because a mapping
 * that is only tested against hand-made objects can still be wrong about the
 * shape it will actually receive.
 */
const CASES: ReadonlyArray<[sqlstate: string, expected: DomainErrorCode, raisedBy: string]> = [
  ['28000', 'unauthenticated', 'auth.uid() is null inside a write function'],
  ['P0002', 'not_found', 'thesis not found (plpgsql no_data_found)'],
  ['55000', 'invalid_transition', 'wrong lifecycle state'],
  ['23514', 'validation_failed', 'CHECK constraint'],
  ['23505', 'already_exists', 'unique constraint'],
  ['42501', 'forbidden', 'privilege or RLS WITH CHECK denial'],
];

describe('SQLSTATE mapping', () => {
  it.each(CASES)('maps %s to %s (%s)', (sqlstate, expected) => {
    expect(mapSqlState(sqlstate)).toBe(expected);
  });

  it.each(CASES)('surfaces %s from a PostgREST-shaped error', (sqlstate, expected) => {
    const error = toDomainError({
      code: sqlstate,
      message: 'some database message',
      details: null,
      hint: null,
    });

    expect(error.code).toBe(expected);
    expect(error.sqlstate).toBe(sqlstate);
    expect(error.message).toBe('some database message');
  });

  it('falls back to unknown for an unmapped SQLSTATE', () => {
    expect(mapSqlState('42P01')).toBe('unknown');
  });

  it('falls back to unknown when there is no SQLSTATE', () => {
    expect(mapSqlState(null)).toBe('unknown');
    expect(mapSqlState(undefined)).toBe('unknown');
  });

  it('keeps details only when they are a non-empty string', () => {
    expect(
      toDomainError({ code: '23514', message: 'm', details: 'more context' }).details,
    ).toBe('more context');
    expect(toDomainError({ code: '23514', message: 'm', details: '' }).details).toBeUndefined();
  });

  it('handles a thrown Error that never touched Postgres', () => {
    const error = toDomainError(new Error('network down'));
    expect(error).toEqual({ code: 'unknown', message: 'network down' });
  });

  it('handles an arbitrary thrown value', () => {
    expect(toDomainError('boom')).toEqual({ code: 'unknown', message: 'boom' });
  });

  it('does not mistake an Error for a PostgREST error', () => {
    // An Error has `message` but no string `code`, which is the discriminator.
    expect(toDomainError(new Error('x')).sqlstate).toBeUndefined();
  });
});
