#!/usr/bin/env node
/**
 * Meta Business Suite の月間プランナーを短時間で読み、予約時刻と任意テキストを照合する。
 * 使い方: npm run instagram-reels:verify-planner -- --expect 2027-01-05T20:30 [--text 冒頭の文] [--month 2027-01]
 * 表示する月は --month、無ければ --expect の月。今月以外なら月送りボタン（「右/左」または「Right/Left」）で送ってから読む（DN-1422・DN-1429）。
 * 罠: 月の送りに失敗したまま読むと別の月を照合してしまうため、目的の月に着かなければ検査不成立（exit 2）。
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { assessInstagramPlanner, visibleMonthOf } from '../lib/instagram-planner-check.mjs';
import { monthSteps } from '../lib/ig-schedule-date.mjs';
import { leanContextOptions } from '../lib/playwright-launch.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const account = readDataset(ROOT, 'config.ig-account');
const argv = process.argv.slice(2);
const value = (name, fallback = '') => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] ?? fallback : fallback;
};
const expected = value('--expect');
const expectedText = value('--text');
if (expected && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(expected)) {
  throw new Error('--expect は YYYY-MM-DDTHH:MM 形式です');
}
const targetMonth = value('--month') || expected.slice(0, 7);
if (targetMonth && !/^\d{4}-\d{2}$/.test(targetMonth)) throw new Error('--month は YYYY-MM 形式です');
const waitCalendar = (page) => page.waitForFunction(() => [...document.querySelectorAll('*')].filter(node =>
  node.children.length === 0 && /^\d{1,2}日$/u.test((node.textContent || '').trim()) && node.getBoundingClientRect().height > 0).length >= 28,
null, { timeout: 45_000 }).catch(() => {});
const { resolveProfileDir } = await import(
  pathToFileURL(join(ROOT, 'scripts/lib/playwright-auth-profile.mjs')).href
);
const profile = resolveProfileDir(account.authService, { cwd: ROOT, repoRoot: ROOT });
const context = await chromium.launchPersistentContext(profile, leanContextOptions({
  headless: true,
  channel: 'chrome',
  viewport: { width: 1500, height: 1400 },
  locale: 'ja-JP',
  timezoneId: 'Asia/Tokyo',
}));
const page = context.pages()[0] || await context.newPage();
try {
  await page.goto(account.plannerUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForTimeout(7000);
  if (/login|checkpoint|two_factor/u.test(page.url())) throw new Error('Metaログインが必要です');
  await page.locator('[role="button"], button').filter({ hasText: /^月$/u }).first().click({ force: true }).catch(() => {});
  await page.waitForTimeout(4000);
  await waitCalendar(page);
  // 目的の月まで送る（ボタンの文字は「Right」「Left」＋ゼロ幅スペース＝2026-12-10 実測、2026-12-12 からは「右」「左」＋ゼロ幅スペース。両方を受ける）
  let monthReached = true;
  if (targetMonth) {
    for (let guard = 0; guard < 24; guard++) {
      const steps = monthSteps(visibleMonthOf(await page.locator('body').innerText()), targetMonth);
      if (steps === 0) break;
      if (steps === null || guard === 23) { monthReached = false; break; }
      await page.locator('[role="button"], button').filter({ hasText: steps > 0 ? /^(?:Right|右)/u : /^(?:Left|左)/u }).first().click({ force: true });
      await page.waitForTimeout(2500);
      await waitCalendar(page);
    }
  }
  const body = await page.locator('body').innerText();
  const days = await page.$$eval('*', (nodes) => nodes
    .filter((node) => /^\d{1,2}日$/u.test((node.textContent || '').trim()) && node.children.length === 0 && node.getBoundingClientRect().height > 0)
    .map((node) => { const rect = node.getBoundingClientRect(); return { day: (node.textContent || '').trim(), x: Math.round(rect.x), y: Math.round(rect.y) }; }));
  const chips = await page.$$eval('*', (nodes) => nodes
    .filter((node) => /^\d{1,2}:\d{2}$/u.test((node.textContent || '').trim()) && node.children.length === 0 && node.getBoundingClientRect().height > 0)
    .map((node) => { const rect = node.getBoundingClientRect(); return { time: (node.textContent || '').trim(), x: Math.round(rect.x), y: Math.round(rect.y) }; }));
  const assessment = assessInstagramPlanner({ body, days, chips, expected, expectedText });
  const debugDir = join(ROOT, '.local/playwright-ig-bs-debug');
  mkdirSync(debugDir, { recursive: true });
  const screenshot = join(debugDir, 'planner-latest.png');
  await page.screenshot({ path: screenshot, fullPage: true });
  const result = {
    checkedAt: new Date().toISOString(),
    account: account.handle,
    expected: expected || null,
    expectedText: expectedText || null,
    targetMonth: targetMonth || null,
    monthReached,
    verificationScope: 'calendar-time-slot',
    postIdentityVerified: false,
    ...assessment,
    screenshot: screenshot.slice(ROOT.length + 1),
  };
  const stateDir = join(ROOT, '.claude/state/ig-reconcile');
  if (existsSync(stateDir)) writeFileSync(join(stateDir, 'planner-latest.json'), `${JSON.stringify(result, null, 2)}\n`);
  console.log(JSON.stringify(result, null, 2));
  if (!result.pass) process.exitCode = result.calendarReady && monthReached ? 1 : 2;
} finally {
  await context.close();
}
