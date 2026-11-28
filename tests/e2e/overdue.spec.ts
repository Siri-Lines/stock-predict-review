import { expect, test } from '@playwright/test';

import { daysAgo, seedThesesForEmail } from '../support/seed';
import { registerNewUser, waitForHydration } from './support';

/**
 * The one state the UI could not reach on its own.
 *
 * The product refuses a resolve date before tomorrow, so nothing a browser can
 * do produces a thesis whose date has passed. `pending_resolution`, the overdue
 * banner and the 待结算 filter were therefore untestable and unscreenshottable on
 * a fresh install — correct code that had never run.
 *
 * The rows are seeded through a database-owner connection (see
 * tests/support/seed.ts), which is also the only way to backdate `submitted_at`:
 * `submit_thesis()` stamps it with `now()` and the row is immutable afterwards.
 *
 * Everything after the seeding goes through the UI, so what is under test is the
 * page, not the fixture.
 */

const OVERDUE_CLAIM = 'ETH 在结算日收盘价高于 4,000 美元';
const SETTLED_CLAIM = 'SOL 在结算日市值进入前十';
const ACTIVE_CLAIM = 'BTC 年内突破 120,000 美元';

test('an overdue thesis is marked in the list and reachable by the filter', async ({ page }) => {
  const email = await registerNewUser(page);
  await expect(page.getByRole('heading', { name: '还没有观点' })).toBeVisible();

  const inThirtyDays = new Date(Date.now() + 30 * 86_400_000);

  await seedThesesForEmail(email, [
    // Past its resolve date with no resolution event: the state this test exists
    // for. Nothing in the UI can create it.
    { claim: OVERDUE_CLAIM, submittedAt: daysAgo(40), resolveAt: daysAgo(3) },
    // Settled one day after its resolve date, so it is ordinary, not early.
    {
      claim: SETTLED_CLAIM,
      submittedAt: daysAgo(10),
      resolveAt: daysAgo(2),
      outcome: true,
      resolvedAt: daysAgo(1),
    },
    { claim: ACTIVE_CLAIM, submittedAt: daysAgo(2), resolveAt: inThirtyDays },
  ]);

  await page.goto('/theses');
  await waitForHydration(page);

  // The banner is a claim about the whole journal, so it appears on the
  // unfiltered list and names the count.
  await expect(page.getByText('有 1 条观点已到期但还没结算。')).toBeVisible();

  // The row is marked with words as well as the amber gutter — colour alone is
  // never the signal. `已到期` sits beside the badge that already says 待结算, and
  // the line below says how late it is: three different facts, no repetition.
  await expect(page.getByText('已到期', { exact: true })).toBeVisible();
  await expect(page.getByText('已过期 3 天', { exact: true })).toBeVisible();
  await expect(page.getByText(OVERDUE_CLAIM)).toBeVisible();

  // The filter is a URL, so it is a link that works without JavaScript having
  // done anything but render.
  await page.getByRole('link', { name: '待结算', exact: true }).click();
  await page.waitForURL('**/theses?status=pending_resolution');

  await expect(page.getByText(OVERDUE_CLAIM)).toBeVisible();
  await expect(page.getByText(SETTLED_CLAIM)).toHaveCount(0);
  await expect(page.getByText(ACTIVE_CLAIM)).toHaveCount(0);

  // Once you are looking at the overdue rows, the banner telling you to look at
  // them would be noise.
  await expect(page.getByText(/条观点已到期但还没结算/)).toHaveCount(0);
});
