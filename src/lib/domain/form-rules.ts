/**
 * Input rules that belong to the product, not to the database.
 *
 * The database requires only `resolve_at > submitted_at`. The product requires
 * "not earlier than tomorrow", which is *stricter* than the constraint. It is
 * enforced here and in the form, and deliberately NOT in the shared Zod schema —
 * putting it there would make the schema disagree with the migration, which is
 * the exact drift `tests/integration/limits.test.ts` exists to catch.
 *
 * So: this is a UX rule, not a security boundary. If it is bypassed, the
 * database still refuses a resolve date in the past.
 */

export const MIN_RESOLVE_LEAD_DAYS = 1;

/** Midnight local time, `MIN_RESOLVE_LEAD_DAYS` from today. */
export function earliestResolveDate(now: Date = new Date()): Date {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + MIN_RESOLVE_LEAD_DAYS);
  return date;
}

/** `YYYY-MM-DD` in local time — the format `<input type="date">` expects. */
export function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * A resolve date far enough out to be a plausible example.
 *
 * The claim example is generated from this rather than written down: a
 * hard-coded date becomes a wrong example within a few months, and an example
 * that has already expired teaches the opposite of the rule it illustrates.
 */
export const CLAIM_EXAMPLE_LEAD_MONTHS = 3;

export function exampleResolveDate(now: Date = new Date()): Date {
  const date = new Date(now);
  date.setMonth(date.getMonth() + CLAIM_EXAMPLE_LEAD_MONTHS);
  return date;
}

/**
 * The zone the "not before tomorrow" rule is evaluated in.
 *
 * It is the server's, because that is where the rule runs. Naming it in the form
 * hint is the only honest option: a reader in another zone would otherwise be
 * told a boundary that is off by up to a day, with no way to notice.
 */
export function serverTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
}

/**
 * Parses `YYYY-MM-DD` as local midnight. Returns null for anything malformed,
 * so a caller can show a field error instead of storing an Invalid Date.
 */
export function parseDateInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;

  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (Number.isNaN(date.getTime())) return null;

  // Reject overflow such as 2026-02-31, which Date would roll forward.
  if (
    date.getFullYear() !== Number(year) ||
    date.getMonth() !== Number(month) - 1 ||
    date.getDate() !== Number(day)
  ) {
    return null;
  }

  return date;
}
