import { expect, test } from '@playwright/test';

import { daysAgo, seedThesesForEmail } from '../support/seed';
import { registerNewUser, waitForHydration } from './support';

/**
 * The analysis page, at the two sample sizes where it has to behave differently.
 *
 * The arithmetic is pinned by `tests/unit/stats.test.ts` against hand-computed
 * fixtures; what is tested here is the thing a unit test cannot see — that the
 * page actually changes what it claims as the sample crosses the threshold, and
 * that it never editorialises in between.
 */

/** `n` settled theses, resolved one day after their own resolve date. */
function settled(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    claim: `第 ${index + 1} 条用于统计的观点`,
    probability: 70,
    submittedAt: daysAgo(60 + index),
    resolveAt: daysAgo(30 + index),
    resolvedAt: daysAgo(29 + index),
    outcome: index % 2 === 0,
  }));
}

test('says nothing it cannot carry, and changes its claim at 20', async ({ page }) => {
  const email = await registerNewUser(page);

  // ---- nothing at all ---------------------------------------------------
  await page.goto('/analysis');
  await waitForHydration(page);
  await expect(page.getByRole('heading', { name: '还没有可分析的数据' })).toBeVisible();

  // ---- a small sample: numbers shown, conclusion refused -----------------
  await seedThesesForEmail(email, [
    ...settled(3),
    // Cancelled, not settled: it must appear in the composition and must not
    // appear in any denominator. This is the mitigation design-notes §8 asks
    // for — the escape hatch is visible.
    {
      claim: '失效条件触发后取消的那条',
      submittedAt: daysAgo(50),
      resolveAt: daysAgo(20),
      cancelledAt: daysAgo(19),
      cancelReason: 'ETF 连续四周净流出，前提不再成立',
    },
  ]);

  await page.goto('/analysis');
  await waitForHydration(page);

  // Three settled is below the threshold, and the page says so by name.
  await expect(page.getByText('已结算 3 条，低于 20 条')).toBeVisible();

  // The numbers are still there — hiding them would be the other failure.
  await expect(page.getByText('n = 3')).toHaveCount(2);

  // The baseline is on the page, not just in the constant: a Brier score without
  // the number that always saying 50% would score is unreadable.
  await expect(page.getByText('50% 基准 0.250')).toBeVisible();

  // A bucket under five is labelled, and labelled exactly once — the note under
  // the table explains the rule, and must not be mistaken for the tag itself.
  await expect(page.getByText('样本不足', { exact: true })).toHaveCount(1);

  // 3 of 4 settled, 1 of 4 cancelled. Both shares are on the page, so a
  // journal that has been quietly emptying itself shows it.
  await expect(page.getByText('75%')).toBeVisible();
  await expect(page.getByText('25%')).toBeVisible();

  // The secondary metric exists and is labelled as what it is.
  await expect(page.getByText('次要指标')).toBeVisible();

  // No verdict about the person. This is the assertion that fails if someone
  // later adds a sentence about overconfidence to a page with three data points.
  await expect(page.getByText(/偏自信|偏保守|过于自信/)).toHaveCount(0);

  // ---- enough sample: the qualification goes away ------------------------
  await seedThesesForEmail(email, settled(20));

  await page.goto('/analysis');
  await waitForHydration(page);

  await expect(page.getByText('n = 23')).toHaveCount(2);
  await expect(page.getByText(/低于 20 条/)).toHaveCount(0);

  // Still no verdict, now with a sample that does not excuse one.
  await expect(page.getByText(/偏自信|偏保守|过于自信/)).toHaveCount(0);
});
