import { describe, expect, it } from 'vitest';

import { APP_NAME, DEFAULT_LOCALE } from '@/lib/constants';

/**
 * Stage 1a has no domain logic yet, so this file verifies the harness itself:
 * that Vitest runs, and that the `@/*` alias resolves from tests — a
 * misconfiguration that otherwise only surfaces once real modules exist.
 */
describe('test harness', () => {
  it('runs and resolves the @ alias', () => {
    expect(APP_NAME).toBe('Market Mind');
  });

  /**
   * Not a trivial assertion: `<html lang>` drives the price-move colour
   * convention (zh = red up / green down). If someone changes the default
   * locale, every gain/loss colour in the product flips — so it should be a
   * deliberate, reviewed change, not a silent one.
   */
  it('pins the locale that selects the price-move colour convention', () => {
    expect(DEFAULT_LOCALE).toBe('zh');
  });
});
