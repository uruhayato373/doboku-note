import { expect, test, type Page } from '@playwright/test';

/**
 * サイト内検索の 0 件・失敗からの復帰。静的出力の Pagefind の実物の索引で見る。
 * 0 件・失敗のあいだは、右の欄にも結果の一覧にも広告の枠を出さない。
 */
const results = (page: Page) => page.locator('[data-cta-label="search-results"] a');
const ads = (page: Page) => page.locator('[data-adsense]:visible');
const NOT_FOUND = 'жщюя';

test('資格で絞り込んで 0 件なら、語を保ったまま絞り込みを外せて、戻るで元に戻る', async ({ page }) => {
  await page.goto(`/search?q=${encodeURIComponent('スランプ')}&category=administrative-scrivener`);
  const clear = page.getByRole('button', { name: /絞り込みを外して \d+件を見る/ });
  await expect(clear).toBeVisible();
  await expect(ads(page)).toHaveCount(0);
  await clear.press('Enter');
  await expect(results(page).first()).toBeVisible();
  await expect(page).toHaveURL(/\/search\?q=[^&]+$/);
  await page.goBack();
  await expect(clear).toBeVisible();
});

test('どこにも無い語では、資格・分野の入口を出す', async ({ page }) => {
  await page.goto(`/search?q=${encodeURIComponent(NOT_FOUND)}`);
  await expect(page.getByText(`「${NOT_FOUND}」に一致する記事が見つかりませんでした`)).toBeVisible();
  await expect(page.getByRole('heading', { name: '試験から探す' })).toBeVisible();
  await expect(ads(page)).toHaveCount(0);
});

test('索引を読めないときは読者向けの文と再試行を出し、つながれば同じ語で結果が出る', async ({ page }) => {
  await page.route('**/pagefind/**', (route) => route.abort());
  await page.goto(`/search?q=${encodeURIComponent('スランプ')}`);
  await expect(page.getByText('検索データを読み込めませんでした')).toHaveCount(1);
  await expect(page.locator('main')).not.toContainText('npm run');
  await expect(ads(page)).toHaveCount(0);
  await page.unroute('**/pagefind/**');
  await page.getByRole('button', { name: '再試行' }).click();
  await expect(results(page).first()).toBeVisible();
});

test('全角と余分な空白でも、半角と同じ件数になる', async ({ page }) => {
  const count = async (q: string) => {
    await page.goto(`/search?q=${encodeURIComponent(q)}`);
    await expect(results(page).first()).toBeVisible();
    return (await page.getByText(/の検索結果: \d+件/).innerText()).match(/(\d+)件/)?.[1];
  };
  expect(await count('ＰＣ\u3000\u3000工法')).toBe(await count('PC 工法'));
});

test('記事を開いて戻ると、検索語・ページ・結果が残る', async ({ page }) => {
  await page.goto(`/search?q=${encodeURIComponent('コンクリート')}&page=2`);
  const first = results(page).first();
  const title = await first.innerText();
  await first.click();
  await expect(page).not.toHaveURL(/\/search/);
  await page.goBack();
  await expect(page).toHaveURL(/page=2/);
  await expect(results(page).first()).toHaveText(title, { useInnerText: true });
});

test('「1土木」と略しても、1級土木の入口が先頭のページに出る', async ({ page }) => {
  await page.goto(`/search?q=${encodeURIComponent('1土木')}`);
  await expect(results(page).first()).toBeVisible();
  await expect(page.locator('[data-cta-label="search-results"] a[href^="/exam/civil-construction-1"]').first()).toBeVisible();
});

test('続けて別の語を入れると、最後の語の結果だけが残る', async ({ page }) => {
  await page.goto('/search');
  const box = page.locator('main input[role="combobox"]').first();
  await box.fill('スランプ');
  await box.fill('ブリーディング');
  await box.press('Enter');
  await expect(page.getByText(/「?ブリーディング」?の検索結果: \d+件/)).toBeVisible();
  await expect(page).toHaveURL(/q=%E3%83%96/);
});

test('最後のページを超えた番号でも、空の一覧のまま止まらない', async ({ page }) => {
  await page.goto(`/search?q=${encodeURIComponent('スランプ')}&page=9999`);
  await expect(page.locator('[data-cta-label="search-results"] a').first()).toBeVisible();
});

test('結果がちょうど 1 件なら、件数と 1 件だけを出し、ページ送りと 0 件の文は出さない', async ({ page }) => {
  // 1 件になる語は索引の中身で変わるので、索引の応答を 1 件に差し替えて固定する
  await page.route('**/pagefind/pagefind.js*', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `const data = { url: '/exam/civil-construction-1/textbook/scraper.html', meta: { title: '一件だけの記事' }, excerpt: '抜粋', filters: {} };
export async function options() {}
export async function init() {}
export async function search() { const results = [{ id: 'one', data: async () => data }]; return { results, unfilteredResultCount: 1, filters: {}, totalFilters: {} }; }
export async function filters() { return {}; }
export async function preload() {}`,
  }));
  await page.goto(`/search?q=${encodeURIComponent('一件')}`);
  await expect(page.getByText('「一件」の検索結果: 1件')).toBeVisible();
  await expect(results(page)).toHaveCount(1);
  await expect(results(page)).toContainText('一件だけの記事');
  await expect(page.getByText('一致する記事が見つかりませんでした')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /絞り込みを外して/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '前へ', exact: true })).toHaveCount(0);
});
