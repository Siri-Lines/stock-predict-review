/**
 * Presentation formatting. No business rules live here.
 *
 * Two rules from the token layer apply to every number and date rendered by the
 * app, and both are enforced by the call sites rather than by this module:
 * numerics carry `.tnum`, and a probability never appears without its unit.
 *
 * There is deliberately no `toLocaleDateString`: the server renders these, and a
 * locale-dependent format would differ between the server's locale and the
 * browser's, producing a hydration mismatch on every page. `YYYY-MM-DD` is
 * unambiguous, sorts correctly, and is what a date input expects.
 */

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** `2026-12-15` — the date half, in the reader's local timezone. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `2026-12-15 14:03` — for event timestamps, where the time matters. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${formatDate(iso)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Probabilities are whole percentages; the database stores 1–99 as smallint. */
export function formatProbability(value: number | null): string {
  return value === null ? '—' : `${value}%`;
}

/** Prices keep the scale the author typed. `numeric` arrives as a JSON number. */
export function formatPrice(value: number | null, currency: string | null): string {
  if (value === null) return '—';
  return currency ? `${value} ${currency}` : String(value);
}

/**
 * A relative day count, used on list rows to answer "how long until this
 * settles?" without the reader doing date arithmetic in their head.
 */
export function daysUntil(iso: string, now: Date = new Date()): number {
  const target = new Date(iso);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - start.getTime()) / 86_400_000);
}

/**
 * A Brier score: three decimals, fixed.
 *
 * `toFixed` rather than `Intl.NumberFormat`: these are rendered on the server,
 * and a locale-dependent decimal separator would differ between the server's
 * locale and the browser's, producing a hydration mismatch — the same reason
 * `formatDate` avoids `toLocaleDateString`.
 */
export function formatScore(value: number | null): string {
  return value === null ? '—' : value.toFixed(3);
}

/** A fraction as a whole percentage. `null` renders as an em dash, not as 0%. */
export function formatShare(value: number | null): string {
  return value === null ? '—' : `${Math.round(value * 100)}%`;
}

/** A mean on a 0–10 or 0–100 scale, one decimal. */
export function formatAverage(value: number | null, digits = 1): string {
  return value === null ? '—' : value.toFixed(digits);
}

/** A signed difference, so a reader never has to infer the direction. */
export function formatDelta(value: number, digits = 1): string {
  const fixed = Math.abs(value).toFixed(digits);
  if (value === 0) return '0';
  return `${value > 0 ? '+' : '−'}${fixed}`;
}
