import { expect, test } from '@playwright/test';

import { createThesis, registerNewUser, waitForHydration } from './support';

/**
 * Trades: recording a fill, with and without a thesis attached.
 *
 * The "without" case is not an edge case to be tolerated — recording what you
 * actually did before you have articulated why is the normal order of events,
 * and a trade log that forced a link would either block it or attach something
 * arbitrary.
 */

test('a fill can be recorded with or without a thesis, and shows up in both places', async ({
  page,
}) => {
  const claim = 'ETH 在 2026-06-30 前突破 6,000 美元';

  await registerNewUser(page);
  const detailUrl = await createThesis(page, { claim, assetSymbol: 'ETH', probability: '45' });

  // ---- a fill linked to that thesis -----------------------------------
  await page.goto('/trades/new');
  await waitForHydration(page);
  await expect(page.getByRole('heading', { name: '记一笔交易' })).toBeVisible();

  await page.getByLabel('标的代码').fill('ETH');
  await page.getByLabel('方向').selectOption('buy');
  await page.getByLabel('数量').fill('2');
  await page.getByLabel('成交价').fill('3100');
  await page.getByLabel('币种').fill('USD');
  const thesisId = detailUrl.split('/').pop() ?? '';
  await page.getByLabel('关联观点').selectOption(thesisId);
  await page.getByRole('button', { name: '保存' }).click();

  await page.waitForURL('**/trades');
  const linkedRow = page.getByRole('listitem').filter({ hasText: 'ETH' }).first();
  await expect(linkedRow).toContainText('2');
  await expect(linkedRow).toContainText('3100');
  await expect(linkedRow.getByRole('link', { name: /ETH/ })).toBeVisible();

  // ---- a fill with no thesis at all -----------------------------------
  await page.goto('/trades/new');
  await waitForHydration(page);

  await page.getByLabel('标的代码').fill('SOL');
  await page.getByLabel('方向').selectOption('sell');
  await page.getByLabel('数量').fill('10');
  await page.getByLabel('成交价').fill('95.5');
  await page.getByLabel('币种').fill('USD');
  await page.getByRole('button', { name: '保存' }).click();

  await page.waitForURL('**/trades');
  const unlinkedRow = page.getByRole('listitem').filter({ hasText: 'SOL' });
  await expect(unlinkedRow).toContainText('未关联');

  // ---- the link is visible from the thesis side -----------------------
  await page.goto(detailUrl);
  await waitForHydration(page);

  await expect(page.getByRole('heading', { name: '关联观点' })).toBeVisible();
  await expect(page.getByText('3100')).toBeVisible();
  // The unlinked trade must not appear here.
  await expect(page.getByText('95.5')).toHaveCount(0);
});
