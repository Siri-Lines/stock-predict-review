import { expect, test, type Page } from '@playwright/test';

/**
 * The one flow the product exists for, start to finish:
 *
 *   register → create a thesis → confirm the freeze → land on the detail page
 *   → reload → it is still there, unchanged.
 *
 * The reload is the assertion that matters. Everything before it proves the
 * form works; the reload proves the record was written to the database and is
 * read back by a different request, which is the difference between a journal
 * and a to-do list.
 */

function isoDate(daysFromNow: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Waits for React to take over, not merely for the HTML to arrive.
 *
 * Without this the first click can land on server-rendered markup and be handled
 * by the browser's default form submission — a GET that throws away everything
 * typed. The app raises `data-hydrated` on `<html>` when it is ready; see
 * src/components/domain/hydration-signal.tsx.
 */
async function waitForHydration(page: Page): Promise<void> {
  await page.waitForSelector('html[data-hydrated="true"]', { state: 'attached' });
}

test('a frozen thesis survives a reload', async ({ page }) => {
  // Fresh address every run: a retry must not collide with the account the
  // first attempt created, and the emails are cheap to throw away.
  const email = `e2e-${crypto.randomUUID()}@example.com`;
  const password = 'e2e-password-1';

  await page.goto('/login');
  await waitForHydration(page);

  await page.getByRole('textbox', { name: '邮箱' }).fill(email);
  await page.getByLabel('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: '创建账号' }).click();

  // Sign-up returns a session locally (email confirmation is off), so the app
  // lands on the journal rather than on a "check your inbox" screen.
  await page.waitForURL('**/theses');
  await expect(page.getByRole('heading', { name: '我的观点' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '还没有观点' })).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: '新建观点' }).click();
  await page.waitForURL('**/theses/new');

  const claim = 'BTC 在 2026-06-30 收盘价高于 80,000 美元';

  await page.getByLabel('标的代码').fill('BTC');
  await page.getByLabel('市场').selectOption('CRYPTO');
  await page.getByLabel('命题').fill(claim);
  await page.getByLabel('概率').fill('60');
  await page.getByLabel('结算日').fill(isoDate(30));
  await page.getByLabel('论点正文').fill('减半后供给收缩，现货 ETF 持续净流入。');

  await page.getByRole('button', { name: '下一步：确认冻结' }).click();

  // The confirmation screen must show what is about to become permanent,
  // including the probability that will be frozen.
  await expect(page.getByRole('heading', { name: '确认冻结' })).toBeVisible();
  await expect(page.getByText(claim, { exact: true })).toBeVisible();
  await expect(page.getByText('60%', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '确认并冻结' }).click();

  await page.waitForURL(/\/theses\/[0-9a-f-]{36}$/);
  const detailUrl = page.url();

  await expect(page.getByText(claim, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '事件时间线' })).toBeVisible();
  await expect(page.getByText('创建并冻结')).toBeVisible();

  // The detail page shows the frozen 60% twice — as the current probability and
  // as the initial one — because on a fresh thesis nothing has moved yet. Both
  // being present is the assertion, not a duplicate to work around.
  await expect(page.getByText('60%', { exact: true })).toHaveCount(2);

  // The record is not editable, and the page says so rather than offering an
  // edit control that the database would refuse anyway.
  await expect(page.getByRole('heading', { name: '追加更新' })).toBeVisible();
  await expect(page.getByRole('button', { name: '编辑' })).toHaveCount(0);

  await page.reload();
  await waitForHydration(page);

  expect(page.url()).toBe(detailUrl);
  await expect(page.getByText(claim, { exact: true })).toBeVisible();
  await expect(page.getByText('60%', { exact: true })).toHaveCount(2);

  // And it is in the list, read back by a separate request.
  await page.getByRole('link', { name: '← 返回列表' }).click();
  await page.waitForURL('**/theses');
  await expect(page.getByText(claim, { exact: false })).toBeVisible();
});
