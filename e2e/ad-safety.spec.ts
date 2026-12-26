import { expect, test, type Page } from '@playwright/test';
import { judgeAdSafety, readPageStateInPage, sweepAdSafetyInPage } from '../scripts/lib/ad-safety-inspect.mjs';

// 固定・追従の操作部品が、スクロールのどの位置でも AdSense の枠に重ならないこと（2026-12-26 の全ページ診断の回帰）。
// 全ページは npm run audit-ad-safety。ここは型の違う代表だけを、広告を要求しない手元の目印で見る。
const ROUTES = [
  '/', '/exam/civil-construction-1', '/practice',
  '/exam/civil-construction-1/primary/r08-a', '/exam/civil-construction-2/secondary/r08',
  '/exam/pe-comprehensive-management/past-exams/r06-primary', '/exam/pe-comprehensive-management/keywords/front-loading',
  '/exam/civil-construction-1/textbook/scraper', '/practice/formwork-removal-timing', '/laws/construction-business-act',
  '/standards/mlit/common/1-3', '/search?q=コンクリート',
];

for (const route of ROUTES) {
  test(`操作部品が広告の枠に重ならない: ${route}`, async ({ page }) => {
    test.setTimeout(60_000);
    const response = await page.goto(route);
    if (route.startsWith('/search')) await expect(page.locator('[data-adsense]').first()).toBeAttached();
    await expect.poll(() => page.locator('[data-adsense]:not([data-adsense-preview])').count()).toBe(0);
    const state = await page.evaluate(readPageStateInPage);
    const sweeps = [await page.evaluate(sweepAdSafetyInPage, {})];
    if (state.questionJump) sweeps.push(await page.evaluate(sweepAdSafetyInPage, { expand: true, maxSlots: 2 }));
    expect(state.slots.length, '広告の枠が無いページを検査している').toBeGreaterThan(0);
    expect(judgeAdSafety({ status: response!.status(), contentType: response!.headers()['content-type'], state, sweeps, failedAssets: [], viewport: page.viewportSize()! })).toEqual([]);
  });
}

const EXAM = '/exam/civil-construction-2/secondary/r08';
const bar = (page: Page) => page.locator('[data-cta-label="question-bar"]');
const toBottom = (page: Page) => page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
/** 設問の見出しを画面の上端へ置く（at は番号の一覧での順。-1 は最後の設問） */
const toQuestion = (page: Page, at: number) => page.evaluate((n) => {
  const id = [...document.querySelectorAll('#question-jump ol a')].at(n)!.getAttribute('href')!.slice(1);
  document.getElementById(decodeURIComponent(id))!.scrollIntoView({ behavior: 'instant', block: 'start' });
}, at);

test('番号バーは最後の設問まで使え、解説が終わると一覧ごと閉じ、戻ると再び出る', async ({ page }) => {
  await page.goto(EXAM);
  await toQuestion(page, -1);
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole('button').click();
  await expect(page.locator('#question-bar-panel')).toBeVisible();
  await toBottom(page);
  await expect(bar(page)).toHaveCount(0);
  await toQuestion(page, -1);
  await expect(bar(page)).toBeVisible();
  await expect(page.locator('#question-bar-panel')).toHaveCount(0);
});

test('番号バーから別の設問へ移れ、Escape で閉じてボタンへ戻る', async ({ page }) => {
  await page.goto(EXAM);
  await toQuestion(page, 1);
  const toggle = bar(page).getByRole('button');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await toggle.click();
  const chip = page.locator('#question-bar-panel ol a').nth(4);
  const id = decodeURIComponent((await chip.getAttribute('href'))!.slice(1));
  await chip.click();
  await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
});

test('番号バーの操作中に消えたら、読んでいた設問へフォーカスが移る', async ({ page }) => {
  await page.goto(EXAM);
  await toQuestion(page, -1);
  await bar(page).getByRole('button').focus();
  await toBottom(page);
  await expect(bar(page)).toHaveCount(0);
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('H2');
});

test('解説を開いて本文が伸びても、番号バーは最後の設問で使える', async ({ page }) => {
  await page.goto(EXAM);
  await toQuestion(page, -1);
  await page.evaluate(() => document.querySelectorAll('main details').forEach((d) => { (d as HTMLDetailsElement).open = true; }));
  await toQuestion(page, -1);
  await expect(bar(page)).toBeVisible();
});

test('「ページの先頭へ」は本文の後にあり、押すと先頭へ戻って URL は変わらない', async ({ page }) => {
  await page.goto(EXAM);
  const link = page.getByRole('link', { name: 'ページの先頭へ' });
  await toBottom(page);
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await link.click();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  expect(new URL(page.url()).hash).toBe('');
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('HEADER');
  // 右下の固定ボタンは置かない（スクロールの途中で枠に重なる）
  await page.evaluate(() => scrollTo({ top: 1500, behavior: 'instant' }));
  await expect(page.getByRole('button', { name: 'ページの先頭に戻る' })).toHaveCount(0);
});

test('検索語なし・0 件では手動の枠を出さず、結果があるときだけ出し、消したら残さない', async ({ page }) => {
  await page.goto('/search');
  await expect(page.locator('main')).toBeVisible();
  await expect(page.locator('[data-adsense]')).toHaveCount(0);
  await page.goto('/search?q=コンクリート');
  await expect(page.locator('[data-adsense]').first()).toBeAttached();
  const box = page.locator('main').getByPlaceholder('キーワードを入力して検索...');
  await box.fill('жщюя');
  await box.press('Enter');
  await expect(page.getByText('一致する記事が見つかりませんでした')).toBeVisible();
  await expect(page.locator('[data-adsense]')).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('[data-adsense]').first()).toBeAttached();
});
