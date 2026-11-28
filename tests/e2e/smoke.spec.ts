import { expect, test } from '@playwright/test';

import { createThesis, registerNewUser, waitForHydration } from './support';

/**
 * The full arc, in one browser, against one real database:
 *
 *   register → create → confirm the freeze → append an update → settle
 *   → review → reload → everything is still there → cancel a second thesis.
 *
 * The reload is the assertion that matters. Everything before it proves the
 * forms work; the reload proves the record was written and is read back by a
 * different request, which is the difference between a journal and a to-do list.
 */

test('a thesis survives create, update, settle and review', async ({ page }) => {
  const claim = 'BTC 在 2026-06-30 收盘价高于 80,000 美元';

  await registerNewUser(page);
  await expect(page.getByRole('heading', { name: '还没有观点' })).toBeVisible();

  const detailUrl = await createThesis(page, { claim, probability: '60' });

  await expect(page.getByText(claim, { exact: true })).toBeVisible();
  // Exactly two: current and initial. They are equal before any update, and the
  // page deliberately shows both rather than collapsing a freshly frozen record
  // into a single number.
  await expect(page.getByText('60%', { exact: true })).toHaveCount(2);

  // ---- append an update ------------------------------------------------
  await page.getByLabel('更新内容').fill('ETF 单周净流入 21 亿美元，为历史第三高。判断维持。');
  await page.getByLabel('新概率（选填）').fill('70');
  // `exact` because "取消原因（选填）" — the cancel form's textarea, in the
  // neighbouring column — also contains "原因（选填）".
  await page.getByLabel('原因（选填）', { exact: true }).fill('资金面强于预期');
  await page.getByRole('button', { name: '追加', exact: true }).click();

  const updateEvent = page.getByRole('listitem').filter({ hasText: '追加更新' });
  await expect(updateEvent).toContainText('ETF 单周净流入');
  await expect(updateEvent).toContainText('70%');

  // The frozen 60 stays visible next to the new 70 — that is the point of an
  // initial-vs-current pair. Two values, so `60%` narrows to exactly one node:
  // the update moved the current probability, not the frozen one.
  await expect(page.getByText('60%', { exact: true })).toHaveCount(1);
  await expect(page.getByText('70%', { exact: true })).toHaveCount(1);

  // ---- settle: early, because the resolve date has not arrived ---------
  await page.getByRole('radio', { name: '命题为真' }).check();

  // This thesis cannot be settled on time — its resolve date is in the future —
  // so settling it means settling it early, and the note becomes mandatory. The
  // guard has to hold before the browser can reach a confirmation screen: a
  // reason for judging before the deciding moment is the whole record.
  await page.getByRole('button', { name: '下一步：确认结算' }).click();
  await expect(page.getByRole('heading', { name: '确认结算' })).toHaveCount(0);
  // `filter`, because Next's route announcer is also role="alert" — the element
  // is not the only alert on the page, the message is what identifies it.
  await expect(page.getByRole('alert').filter({ hasText: '提前结算必须在备注里写清楚' })).toBeVisible();

  await page.getByLabel('备注', { exact: true }).fill('价格连续三日收在目标价之上，命题前提已经成立。');
  await page.getByRole('button', { name: '下一步：确认结算' }).click();

  await expect(page.getByRole('heading', { name: '确认结算' })).toBeVisible();
  await expect(page.getByText('结算不可撤销', { exact: false })).toBeVisible();

  // The second screen names what the first one deliberately did not: this is
  // early, by N days. That is the extra step early settlement was given.
  await page.getByRole('button', { name: '下一步：确认提前结算' }).click();

  await expect(page.getByRole('heading', { name: '提前结算' })).toBeVisible();
  await expect(page.getByText(/提前 \d+ 天结算/)).toBeVisible();
  await expect(page.getByText('提前结算不可撤销', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: '确认提前结算，不可撤销' }).click();

  await expect(page.getByText('已结算', { exact: true })).toBeVisible();
  // The mark is on the record itself, not only in the form copy that produced it.
  await expect(page.getByText('结算时机')).toBeVisible();
  await expect(page.getByText(/提前 \d+ 天结算/)).toBeVisible();
  // No way back: the append form is replaced by the locked notice.
  await expect(page.getByRole('heading', { name: '追加更新' })).toHaveCount(0);
  await expect(page.getByText('当前状态不允许继续追加更新。')).toBeVisible();

  // ---- review ----------------------------------------------------------
  await expect(page.getByRole('heading', { name: '复盘' })).toBeVisible();

  // Two dimensions scored, three left at the default "not applicable".
  const judgement = page.getByRole('group', { name: '判断' });
  await judgement.getByRole('checkbox', { name: '不适用' }).uncheck();
  await judgement.getByRole('slider').fill('8');

  const timing = page.getByRole('group', { name: '时机' });
  await timing.getByRole('checkbox', { name: '不适用' }).uncheck();
  await timing.getByRole('slider').fill('7');

  await page.getByLabel('主要原因（选填）').fill('资金面比预期强');
  await page.getByLabel('教训（选填）').fill('进场偏晚');

  await page.getByRole('button', { name: '下一步：确认复盘' }).click();

  // The last screen before an immutable row: what will be saved, including the
  // dimensions that will be stored as null rather than as 0.
  await expect(page.getByRole('heading', { name: '确认复盘' })).toBeVisible();
  await expect(page.getByText('8 / 10', { exact: true })).toBeVisible();
  await expect(page.getByText('7 / 10', { exact: true })).toBeVisible();
  await expect(page.getByText('不适用', { exact: true })).toHaveCount(3);

  await page.getByRole('button', { name: '确认保存复盘' }).click();

  await expect(page.getByRole('heading', { name: '已复盘' })).toBeVisible();
  await expect(page.getByText('8 / 10', { exact: true })).toBeVisible();
  await expect(page.getByText('不适用', { exact: true })).toHaveCount(3);

  // ---- reload ----------------------------------------------------------
  await page.reload();
  await waitForHydration(page);

  expect(page.url()).toBe(detailUrl);
  await expect(page.getByText(claim, { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '已复盘' })).toBeVisible();
  await expect(page.getByText('8 / 10', { exact: true })).toBeVisible();
  await expect(page.getByText('不适用', { exact: true })).toHaveCount(3);

  // Four events: created, updated, resolved, reviewed.
  await expect(page.getByRole('heading', { name: '事件时间线' })).toBeVisible();
  for (const label of ['创建并冻结', '追加更新', '结算', '复盘']) {
    await expect(page.getByRole('listitem').filter({ hasText: label }).first()).toBeVisible();
  }

  // ---- and it is in the list, read back by a separate request -----------
  await page.getByRole('link', { name: '← 返回列表' }).click();
  await page.waitForURL('**/theses');
  await expect(page.getByText(claim, { exact: false })).toBeVisible();

  // The filter is a URL, so the same rows are reachable by link.
  await page.getByRole('link', { name: '已复盘', exact: true }).click();
  await page.waitForURL('**/theses?status=reviewed');
  await expect(page.getByText(claim, { exact: false })).toBeVisible();

  // No countdown on a closed record. This thesis was settled well before its
  // resolve date, so the card used to read "还有 30 天" beside an 已复盘 badge —
  // a wait that had already ended.
  await expect(page.getByText(/还有 \d+ 天/)).toHaveCount(0);

  // ---- cancel: the reason is required, and there is no way past it -------
  await createThesis(page, { claim: '第二笔测试：失效条件触发时取消' });

  await page.getByRole('button', { name: '下一步：确认取消' }).click();
  // Either the browser's own `required` check or the form's guard stops this;
  // what matters is that an empty reason cannot reach the confirmation screen.
  await expect(page.getByRole('heading', { name: '确认取消' })).toHaveCount(0);

  await page.getByLabel('取消原因').fill('失效条件触发：ETF 连续四周净流出。');
  await page.getByRole('button', { name: '下一步：确认取消' }).click();

  // The reason is read back before it becomes permanent.
  await expect(page.getByRole('heading', { name: '确认取消' })).toBeVisible();
  await expect(page.getByText('失效条件触发：ETF 连续四周净流出。')).toBeVisible();

  await page.getByRole('button', { name: '确认取消，不可撤销' }).click();
  await expect(page.getByText('已取消', { exact: true })).toBeVisible();
});
