import { expect, test, type Page } from '@playwright/test';

// 本文リンクの計測（body_link_click）が、中クリックで落ちず、戻った後に二重にならないことを確かめる。
// 手元のホスト名では計測を送らないので、本番ふうの名前（.test）を手元へ向ける。外部への要求はすべて止める。
const HOST = 'ads-check.test';
test.use({ launchOptions: { args: [`--host-resolver-rules=MAP ${HOST} localhost`] } });
const ARTICLE = '/exam/civil-construction-1/textbook/scraper';

const clicks = (page: Page) => page.evaluate(() => ((window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? [])
  .filter((entry) => entry[0] === 'event' && entry[1] === 'body_link_click').length);

test('中クリックは 1 回数え、右クリックは数えず、戻った後のクリックも 1 回だけ数える', async ({ page, context, baseURL }) => {
  const origin = `http://${HOST}:${new URL(baseURL!).port}`;
  await context.route((url) => url.hostname !== HOST, (route) => route.abort());
  await page.goto(origin + ARTICLE);
  // 本文の文字リンクで、どの面（data-cta）にも属さないもの
  const index = await page.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('main .prose-blog a')]
    .findIndex((a) => a.origin === location.origin && a.pathname !== location.pathname && !a.closest('[data-cta]')));
  expect(index, '検査するリンクが本文に無い').toBeGreaterThanOrEqual(0);
  const link = page.locator('main .prose-blog a').nth(index);
  await link.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500); // ハイドレーション後に聞き手が付く
  await link.click({ button: 'right' });
  expect(await clicks(page)).toBe(0);
  const opened = context.waitForEvent('page');
  await link.click({ button: 'middle' });
  // 開いた別タブを閉じて、元のタブを手前に戻す（裏のタブは操作が進まない）
  await (await opened).close();
  await page.bringToFront();
  await expect.poll(() => clicks(page)).toBe(1);
  const from = page.url();
  // 別タブを閉じた後はマウス操作が進まないことがあるので、左クリックは要素の click() で起こす
  await link.evaluate((a: HTMLAnchorElement) => a.click());
  await expect.poll(() => page.url()).not.toBe(from);
  await expect.poll(() => clicks(page)).toBe(2);
  await page.goBack();
  await expect.poll(() => page.url()).toBe(from);
  await page.waitForTimeout(300);
  expect(await clicks(page), '戻っただけで数えた').toBe(2);
  await page.locator('main .prose-blog a').nth(index).evaluate((a: HTMLAnchorElement) => a.click());
  await expect.poll(() => clicks(page)).toBe(3);
  await page.waitForTimeout(300);
  expect(await clicks(page)).toBe(3);
});
