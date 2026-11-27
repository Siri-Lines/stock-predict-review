import { expect, type Page } from '@playwright/test';

/**
 * Shared steps for the end-to-end suite.
 *
 * Not a page object: these are the three things every test has to do before it
 * can assert anything (wait for the app to be interactive, get an account, write
 * a thesis), and keeping them here means a change to the sign-up screen is one
 * edit rather than one per test.
 */

/**
 * Waits for React to take over, not merely for the HTML to arrive.
 *
 * Submit buttons are disabled until hydration, so a click in the gap does nothing
 * rather than submitting natively. Waiting explicitly keeps that from turning
 * into a retry.
 */
export async function waitForHydration(page: Page): Promise<void> {
  await page.waitForSelector('html[data-hydrated="true"]', { state: 'attached' });
}

/** `YYYY-MM-DD` n days from now, in the browser's local time. */
export function isoDate(daysFromNow: number): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * A fresh account per test.
 *
 * Unique addresses because a retry must not collide with the account the first
 * attempt created — "user already registered" would fail the retry for a reason
 * that has nothing to do with the code under test.
 */
export async function registerNewUser(page: Page): Promise<string> {
  const email = `e2e-${crypto.randomUUID()}@example.com`;

  await page.goto('/login');
  await waitForHydration(page);
  await page.getByRole('textbox', { name: '邮箱' }).fill(email);
  await page.getByLabel('密码', { exact: true }).fill('e2e-password-1');
  await page.getByRole('button', { name: '创建账号' }).click();

  await page.waitForURL('**/theses');
  await expect(page.getByRole('heading', { name: '我的观点' })).toBeVisible();
  return email;
}

export interface ThesisInput {
  claim: string;
  assetSymbol?: string;
  probability?: string;
  days?: number;
}

/** Creates a thesis through the two-step form and returns its detail URL. */
export async function createThesis(page: Page, input: ThesisInput): Promise<string> {
  const { claim, assetSymbol = 'BTC', probability = '60', days = 30 } = input;

  await page.goto('/theses/new');
  await waitForHydration(page);

  await page.getByLabel('标的代码').fill(assetSymbol);
  await page.getByLabel('市场').selectOption('CRYPTO');
  await page.getByLabel('命题').fill(claim);
  await page.getByLabel('概率').fill(probability);
  await page.getByLabel('结算日').fill(isoDate(days));
  await page.getByLabel('论点正文').fill('端到端测试写入的论点正文。');

  await page.getByRole('button', { name: '下一步：确认冻结' }).click();
  await expect(page.getByRole('heading', { name: '确认冻结' })).toBeVisible();
  await page.getByRole('button', { name: '确认并冻结' }).click();

  await page.waitForURL(/\/theses\/[0-9a-f-]{36}$/);
  return page.url();
}
