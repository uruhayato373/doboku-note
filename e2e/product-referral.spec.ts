import { expect, test, type Page } from '@playwright/test';

// 商品カードの表示（product_impression）とクリック（product_click）。
// 手元のホスト名では計測を送らないので、本番ふうの名前（.test）を手元へ向ける。外部への要求はすべて止める。
const HOST = 'ads-check.test';
test.use({ launchOptions: { args: [`--host-resolver-rules=MAP ${HOST} localhost`] } });
const ARTICLE = '/exam/civil-construction-1/guide/strategy';
const LINK = 'main a[href^="https://note.com/dobokunote/"]:visible';

const sent = (page: Page, name: string) => page.evaluate((eventName) => ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [])
  .filter((entry) => entry[0] === 'event' && entry[1] === eventName)
  .map((entry) => (entry[2] as { product_id?: string }).product_id), name);

async function open(page: Page, baseURL: string) {
  const origin = `http://${HOST}:${new URL(baseURL).port}`;
  await page.context().route((url) => url.hostname !== HOST, (route) => route.abort());
  await page.goto(origin + ARTICLE);
  const link = page.locator(LINK).first();
  await expect(link).toBeVisible();
  await link.scrollIntoViewIfNeeded();
  return link;
}

const idOf = (href: string) => new URL(href).pathname.split('/').filter(Boolean).pop()!;
const countOf = async (page: Page, name: string, id: string) => (await sent(page, name)).filter((x) => x === id).length;

test('表示は再描画・再スクロールで増えず、サイト内を移動して戻ると数え直す', async ({ page, baseURL }) => {
  const link = await open(page, baseURL!);
  const id = idOf((await link.getAttribute('href'))!);
  // 同じ商品のリンクがページ内に複数あると、下まで送るうちに増えるので、最初の 1 件が数えられた時点を基準にする
  await expect.poll(() => countOf(page, 'product_impression', id)).toBeGreaterThanOrEqual(1);
  const first = await countOf(page, 'product_impression', id);
  await page.evaluate(() => window.scrollTo(0, 0));
  await link.evaluate((a) => a.parentElement!.appendChild(a)); // 同じリンクを差し直して、観測し直させる
  await link.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  expect(await countOf(page, 'product_impression', id), '再描画・再スクロールで増えた').toBe(first);
  // 別のページへ移って戻る（読み込み直しをしないサイト内の移動）
  await page.locator('a[href="/"]:visible').first().click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  await page.goBack();
  await expect.poll(() => new URL(page.url()).pathname).toBe(ARTICLE);
  await page.locator(LINK).first().scrollIntoViewIfNeeded();
  await expect.poll(() => countOf(page, 'product_impression', id)).toBeGreaterThan(first);
});

test('中クリック（別タブ）もクリックを 1 回数え、右クリックは数えない', async ({ page, context, baseURL }) => {
  const link = await open(page, baseURL!);
  await page.waitForTimeout(500); // ハイドレーション後に聞き手が付く
  await link.click({ button: 'right' });
  expect(await sent(page, 'product_click')).toHaveLength(0);
  const opened = context.waitForEvent('page');
  await link.click({ button: 'middle' });
  await (await opened).close();
  await page.bringToFront();
  await expect.poll(() => sent(page, 'product_click')).toHaveLength(1);
});

test('外部の計測を止めても画面は壊れず、商品のリンクは残る', async ({ page, baseURL }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const link = await open(page, baseURL!);
  const blocked: string[] = [];
  page.on('requestfailed', (request) => blocked.push(new URL(request.url()).hostname));
  await page.reload();
  await expect.poll(() => blocked.some((host) => host.endsWith('googletagmanager.com')), { message: '計測の要求が出ていない（遮断を再現できていない）' }).toBe(true);
  await expect(page.locator('main h1')).toBeVisible();
  await link.scrollIntoViewIfNeeded();
  await link.click({ button: 'middle' });
  await expect(link).toBeVisible();
  expect(errors).toEqual([]);
});
