/**
 * Early settlement: settling before the resolve date.
 *
 * Nothing in the database forbids it — `resolve_thesis` accepts any thesis whose
 * status is `active` or `pending_resolution`, with no comparison against
 * `resolve_at` — so "was this early?" is derived, never stored. That is the same
 * choice as status itself (design-notes §1): the fact is computable from two
 * timestamps that cannot change, so storing a third copy could only drift.
 *
 * **Whole calendar days, not elapsed hours.** Someone who settles at 23:00 the
 * night before a midnight resolve date is early by one day as people say it, not
 * by one hour. Counting calendar days also keeps the marker and the analysis
 * page's "提前结算" count in agreement, because both call this function.
 *
 * The consequence: a settlement earlier the *same* calendar day counts as zero
 * days early and is therefore not marked. That is a deliberate limit of the
 * measure rather than an oversight — marking it "提前 0 天结算" would be worse.
 */

const DAY_MS = 86_400_000;

function startOfLocalDay(iso: string): number | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

/**
 * How many whole calendar days before the resolve date the settlement happened.
 * Zero means "not early", or "the timestamps could not be read".
 */
export function settlementDaysEarly(resolveAt: string, resolvedAt: string): number {
  const resolve = startOfLocalDay(resolveAt);
  const resolved = startOfLocalDay(resolvedAt);
  if (resolve === null || resolved === null) return 0;

  return Math.max(0, Math.round((resolve - resolved) / DAY_MS));
}

/** True when the record was settled before the date that was supposed to decide it. */
export function isEarlySettlement(resolveAt: string, resolvedAt: string | null): boolean {
  if (resolvedAt === null) return false;
  return settlementDaysEarly(resolveAt, resolvedAt) > 0;
}

/**
 * How many days remain before the resolve date, in whole calendar days.
 *
 * Used to decide whether settling *now* would be early, before anything has been
 * written. Same calendar-day arithmetic as above, so the warning the reader sees
 * and the marker they get afterwards cannot disagree.
 */
export function daysBeforeResolve(resolveAt: string, now: Date = new Date()): number {
  const resolve = startOfLocalDay(resolveAt);
  if (resolve === null) return 0;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((resolve - today.getTime()) / DAY_MS));
}
