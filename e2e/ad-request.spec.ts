import { expect, test, type Page } from '@playwright/test';

// 本番の広告の要求の順序（src/components/ads/AdSlot.tsx）を、手元の配信と偽の adsbygoogle で確かめる。
// 手元のホスト名では広告を要求しないので、本番ふうの名前（.test）を手元へ向ける。外部への要求はすべてここで止める。
const HOST = 'ads-check.test';
test.use({ launchOptions: { args: [`--host-resolver-rules=MAP ${HOST} localhost`] } });
const ARTICLE = '/exam/civil-construction-1/textbook/scraper';

type Mode = 'fill' | 'unfilled' | 'blocked' | 'silent';
const RESPONSE: Record<Mode, string> = {
  fill: "ins.appendChild(document.createElement('iframe')); ins.setAttribute('data-ad-status', 'filled');",
  unfilled: "ins.setAttribute('data-ad-status', 'unfilled');",
  blocked: '',
  silent: '',
};
/** 本物と同じく、push のたびに「まだ処理していない最初の ins.adsbygoogle」を取る */
const fakeAds = (mode: Mode) => `(() => {
  window.__ads = []; window.__adErrors = [];
  const run = () => {
    const ins = document.querySelector('ins.adsbygoogle:not([data-adsbygoogle-status])');
    if (!ins) { window.__adErrors.push('no ins'); return; }
    ins.setAttribute('data-adsbygoogle-status', 'done');
    if (!ins.offsetWidth) { window.__adErrors.push('width 0'); return; }
    const slot = ins.closest('[data-adsense]').dataset;
    window.__ads.push(slot.adsense + ':' + (slot.adsensePosition || ''));
    ${RESPONSE[mode]}
  };
  const queued = Array.isArray(window.adsbygoogle) ? window.adsbygoogle : [];
  window.adsbygoogle = { loaded: true, push: run };
  queued.forEach(run);
})();`;

type AdsWindow = { __ads?: string[]; __adErrors?: string[] };
async function open(page: Page, baseURL: string, mode: Mode) {
  const origin = `http://${HOST}:${new URL(baseURL).port}`;
  await page.route((url) => url.hostname !== HOST, (route) => (mode !== 'blocked' && /adsbygoogle\.js/.test(route.request().url())
    ? route.fulfill({ contentType: 'text/javascript', body: fakeAds(mode) })
    : route.abort()));
  await page.goto(origin + ARTICLE);
}
const requests = (page: Page) => page.evaluate(() => (window as unknown as AdsWindow).__ads ?? []);
const errors = (page: Page) => page.evaluate(() => (window as unknown as AdsWindow).__adErrors ?? []);

test('見えている枠は 1 回ずつ要求し、隠れた枠は表示されたときに 1 回だけ要求する', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 844, height: 900 });
  await open(page, baseURL!, 'fill');
  await expect.poll(() => requests(page)).toEqual(['endMultiplex:']);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect.poll(() => requests(page)).toContain('rail:rail-follow');
  await page.waitForTimeout(300);
  const wide = await requests(page);
  expect(new Set(wide).size, '同じ枠を 2 回要求した').toBe(wide.length);
  await page.setViewportSize({ width: 844, height: 900 });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(300);
  expect(await requests(page)).toEqual(wide);
  expect(await errors(page)).toEqual([]);
});

test('サイト内を移動すると、次のページの枠だけを要求する', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, baseURL!, 'fill');
  await expect.poll(() => requests(page)).toEqual(['endMultiplex:']);
  const from = page.url();
  await page.evaluate(() => {
    [...document.querySelectorAll<HTMLAnchorElement>('main a')]
      .find((el) => /textbook\/[a-z]/.test(el.pathname) && el.pathname !== location.pathname)!.click();
  });
  await expect.poll(() => page.url()).not.toBe(from);
  await expect.poll(() => requests(page)).toEqual(['endMultiplex:', 'endMultiplex:']);
  expect(await errors(page)).toEqual([]);
});

test('配信が無い枠は畳む', async ({ page, baseURL }) => {
  await open(page, baseURL!, 'unfilled');
  await expect(page.locator('[data-adsense="endMultiplex"]')).toBeHidden();
});

for (const mode of ['blocked', 'silent'] as const) {
  test(`要求が出ない枠（${mode}）は、画面に入って 8 秒過ぎ、画面の外へ出てから畳む`, async ({ page, baseURL }) => {
    await page.clock.install();
    await open(page, baseURL!, mode);
    const slot = page.locator('[data-adsense="endMultiplex"]');
    await page.clock.runFor(20_000);
    await expect(slot, 'まだ読んでいない下の枠を先に畳んだ').toBeVisible();
    await slot.evaluate((el) => el.scrollIntoView({ behavior: 'instant', block: 'center' }));
    await expect(slot).toBeInViewport();
    await page.clock.runFor(1_000);
    await page.clock.runFor(9_000);
    await expect(slot, '見えている間に畳むと本文がずれる').toBeVisible();
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await expect(slot).toBeHidden();
    await expect(page.locator('main h1')).toBeVisible();
    // 同意や回線の遅れで後から配信されたら戻す
    await slot.evaluate((el) => el.querySelector('ins')!.appendChild(document.createElement('iframe')));
    await expect(slot).toBeVisible();
  });
}

test('広告の JS が読まれる前に別のページへ移っても、次のページの枠を 1 回だけ要求する', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const origin = `http://${HOST}:${new URL(baseURL!).port}`;
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route((url) => url.hostname !== HOST, async (route) => {
    if (!/adsbygoogle\.js/.test(route.request().url())) return route.abort();
    await held;
    return route.fulfill({ contentType: 'text/javascript', body: fakeAds('fill') });
  });
  await page.goto(origin + ARTICLE, { waitUntil: 'domcontentloaded' });
  const queued = () => page.evaluate(() => (window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle?.length ?? 0);
  await expect.poll(queued).toBe(1);
  const from = page.url();
  await page.evaluate(() => {
    [...document.querySelectorAll<HTMLAnchorElement>('main a')]
      .find((el) => /textbook\/[a-z]/.test(el.pathname) && el.pathname !== location.pathname)!.click();
  });
  await expect.poll(() => page.url()).not.toBe(from);
  await expect.poll(queued).toBe(2);
  expect(await requests(page)).toEqual([]);
  release();
  await expect.poll(() => requests(page)).toEqual(['endMultiplex:']);
  await page.waitForTimeout(300);
  expect(await requests(page)).toEqual(['endMultiplex:']);
  // 前のページの待ち分は、取る枠が無い（残った非表示の枠なら幅 0）というエラーが多くても 1 件出るだけ
  expect((await errors(page)).length).toBeLessThanOrEqual(1);
  await expect(page.locator('main h1')).toBeVisible();
});
