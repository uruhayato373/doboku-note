/** X の実予約を取得。ログイン画面・別アカウント・未完了の一覧を空キューと扱わない。 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { resolveProfileDir } from './playwright-auth-profile.mjs';
import { leanContextOptions } from './playwright-launch.mjs';
import { readDataset } from './dataset-io.mjs';
import { assertAccount, parseQueueDate } from './x-ui.mjs';

export { parseQueueDate };

/** 本文冒頭と予約分が一致した行だけを実在と扱う。 */
export function isTweetInQueue(tweet, rows) {
  const normalize = text => String(text || '').replace(/\s+/g, ' ').trim();
  const needle = normalize(tweet.text).slice(0, 40);
  const minute = value => Math.floor(Date.parse(value) / 60000);
  if (!needle || !Number.isFinite(minute(tweet.scheduled_at))) return false;
  return rows.some(row => minute(row.scheduledAt) === minute(tweet.scheduled_at) && normalize(row.text).includes(needle));
}

// X は画面を出さない Chrome に HTTP エラーを返す（2026-12-26 実測）ので、既定で画面を出す。
export async function readScheduledQueue({ root = process.cwd(), headless = false } = {}) {
  const { handle } = readDataset(root, 'config.x-account');
  const ctx = await chromium.launchPersistentContext(resolveProfileDir('x', { cwd: root, repoRoot: root }), leanContextOptions({
    headless, channel: 'chrome', viewport: { width: 1280, height: 1000 },
    locale: 'ja-JP', timezoneId: 'Asia/Tokyo', args: ['--disable-blink-features=AutomationControlled'],
  }));
  try {
    const page = ctx.pages()[0] || await ctx.newPage();
    await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded' });
    await assertAccount(page, handle);
    await page.goto('https://x.com/compose/post/unsent/scheduled', { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: '予約済み', exact: true }).waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForTimeout(2500);
    const rows = new Map(); let stable = 0;
    for (let i = 0; i < 100 && stable < 4; i++) {
      const size = rows.size;
      const items = page.getByRole('dialog').getByRole('listitem').filter({ hasText: /\d{4}年\d+月\d+日.*送信されます/ });
      for (const text of await items.allInnerTexts()) {
        const scheduledAt = parseQueueDate(text);
        if (!scheduledAt) throw new Error('X queue date is unreadable');
        rows.set(text, { text, scheduledAt });
      }
      if (await items.count()) await items.last().scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 900);
      await page.waitForTimeout(650);
      stable = size === rows.size ? stable + 1 : 0;
    }
    if (stable < 4) throw new Error('X queue collection did not reach the end');
    if (!rows.size) {
      const body = await page.locator('body').innerText();
      if (!/予約(?:済み|設定した)(?:の)?(?:ポスト|ツイート)(?:は|が)(?:ありません|ないようです)|作成したポストをすぐに送信しない場合、下書きに保存するか、スケジュールしましょう/.test(body)) {
        throw new Error('X queue empty state was not confirmed');
      }
    }
    return { account: handle, checkedAt: new Date().toISOString(), complete: true, rows: [...rows.values()] };
  } finally { await ctx.close(); }
}
