import type { DomainError } from './errors';

/**
 * Two helpers shared by every write module, so a validation failure looks the
 * same wherever it happens.
 *
 * `invalid_input` is deliberately distinct from `validation_failed`: the latter
 * is Postgres refusing a value (SQLSTATE 23514), the former is the schema
 * refusing it before a request is made. Merging them would make a client-side
 * mistake indistinguishable from a constraint the database enforces — which is
 * exactly the thing the boundary-consistency tests are watching.
 */
export function invalid(message: string): { ok: false; error: DomainError } {
  return { ok: false, error: { code: 'invalid_input', message } };
}

export function formatIssues(error: {
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>;
}): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.map(String).join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ');
}
