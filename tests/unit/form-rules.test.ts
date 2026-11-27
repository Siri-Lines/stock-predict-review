import { describe, expect, it } from 'vitest';

import {
  CLAIM_EXAMPLE_LEAD_MONTHS,
  earliestResolveDate,
  exampleResolveDate,
  parseDateInput,
  serverTimeZone,
  toDateInputValue,
} from '@/lib/domain/form-rules';
import { CLAIM_GUIDANCE } from '@/lib/i18n/strings';

/**
 * The form rules are the product's opinion, not the database's, which is exactly
 * why they need tests: nothing else will notice if they drift.
 */

describe('earliestResolveDate', () => {
  it('is midnight tomorrow, in local time', () => {
    const now = new Date(2026, 10, 26, 15, 42, 9);
    const earliest = earliestResolveDate(now);
    expect(earliest.getHours()).toBe(0);
    expect(earliest.getMinutes()).toBe(0);
    expect(earliest.getDate()).toBe(27);
    expect(earliest.getMonth()).toBe(10);
  });

  it('crosses a month boundary', () => {
    expect(toDateInputValue(earliestResolveDate(new Date(2026, 10, 30, 23, 0)))).toBe('2026-12-01');
  });

  it('crosses a year boundary', () => {
    expect(toDateInputValue(earliestResolveDate(new Date(2026, 11, 31, 8, 0)))).toBe('2027-01-01');
  });
});

describe('parseDateInput', () => {
  it('parses YYYY-MM-DD as local midnight', () => {
    const parsed = parseDateInput('2026-12-26');
    expect(parsed).not.toBeNull();
    expect(parsed?.getFullYear()).toBe(2026);
    expect(parsed?.getMonth()).toBe(11);
    expect(parsed?.getDate()).toBe(26);
    expect(parsed?.getHours()).toBe(0);
  });

  it.each(['', '2026-12', '26-12-2026', '2026/12/26', 'not a date'])(
    'returns null for %s',
    (value) => {
      expect(parseDateInput(value)).toBeNull();
    },
  );

  it('rejects overflow instead of rolling forward', () => {
    // Date(2026, 1, 31) silently becomes March 3rd; a form must not accept it.
    expect(parseDateInput('2026-02-31')).toBeNull();
    expect(parseDateInput('2026-13-01')).toBeNull();
  });

  it('accepts a leap day that exists and rejects one that does not', () => {
    expect(parseDateInput('2028-02-29')).not.toBeNull();
    expect(parseDateInput('2026-02-29')).toBeNull();
  });
});

describe('claim example', () => {
  it('is generated from a date in the future, not written down', () => {
    const now = new Date(2026, 10, 26);
    const example = CLAIM_GUIDANCE.good(toDateInputValue(exampleResolveDate(now)));
    expect(example).toContain('2027-02-26');

    // The regression this guards: a hard-coded year becomes an expired example,
    // and an expired example teaches the opposite of the rule it illustrates.
    const exampleDate = parseDateInput(example.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '');
    expect(exampleDate).not.toBeNull();
    expect(exampleDate!.getTime()).toBeGreaterThan(now.getTime());
  });

  it('leads by a few months', () => {
    expect(CLAIM_EXAMPLE_LEAD_MONTHS).toBeGreaterThanOrEqual(1);
    const now = new Date(2026, 0, 15);
    const target = exampleResolveDate(now);
    expect(target.getMonth()).toBe(CLAIM_EXAMPLE_LEAD_MONTHS);
  });
});

describe('serverTimeZone', () => {
  it('returns something a person can act on', () => {
    // Never empty, and never "undefined" — the form hint interpolates it.
    const zone = serverTimeZone();
    expect(zone.length).toBeGreaterThan(0);
    expect(zone).not.toBe('undefined');
  });
});
