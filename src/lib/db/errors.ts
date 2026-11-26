/**
 * The single place where a PostgreSQL SQLSTATE becomes an application error.
 *
 * Nothing above this layer inspects `error.code`, and nothing above it parses a
 * Postgres message. Each code below is raised deliberately by the migration and
 * is pinned by a pgTAP assertion — see docs/design-notes.md for why 42501 in
 * particular is not self-explanatory.
 */

export type DomainErrorCode =
  | 'invalid_input'
  | 'unauthenticated'
  | 'not_found'
  | 'invalid_transition'
  | 'validation_failed'
  | 'already_exists'
  | 'forbidden'
  | 'unknown';

export interface DomainError {
  code: DomainErrorCode;
  /** Developer-facing. Never render this to a user. */
  message: string;
  /** The raw SQLSTATE, when the failure came from Postgres. */
  sqlstate?: string;
  /** PostgREST's hint/details, kept for logs. */
  details?: string;
}

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: DomainError };

/**
 * SQLSTATE → domain code.
 *
 * `P0002` is used by the write functions for "thesis not found" (it is Postgres's
 * `no_data_found`), not the conventional 404-ish `PGRST116`, because the raise
 * happens inside plpgsql.
 */
const SQLSTATE_TO_CODE: Readonly<Record<string, DomainErrorCode>> = {
  '28000': 'unauthenticated', // auth.uid() is null
  P0002: 'not_found', // thesis not found
  '55000': 'invalid_transition', // wrong lifecycle state
  '23514': 'validation_failed', // CHECK constraint
  '23505': 'already_exists', // unique constraint
  '42501': 'forbidden', // privilege or RLS WITH CHECK denial
};

export function mapSqlState(sqlstate: string | null | undefined): DomainErrorCode {
  if (!sqlstate) return 'unknown';
  return SQLSTATE_TO_CODE[sqlstate] ?? 'unknown';
}

interface PostgrestLikeError {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  hint?: unknown;
}

function isPostgrestLike(error: unknown): error is PostgrestLikeError {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as PostgrestLikeError;
  return typeof candidate.code === 'string' && candidate.message !== undefined;
}

export function toDomainError(error: unknown): DomainError {
  if (isPostgrestLike(error)) {
    const sqlstate = error.code as string;
    return {
      code: mapSqlState(sqlstate),
      message: String(error.message),
      sqlstate,
      details:
        typeof error.details === 'string' && error.details.length > 0
          ? error.details
          : undefined,
    };
  }

  if (error instanceof Error) {
    return { code: 'unknown', message: error.message };
  }

  return { code: 'unknown', message: String(error) };
}

/** PostgREST rejects an RPC whose function does not exist with this code. */
export const UNKNOWN_SQLSTATE = 'XX000';
