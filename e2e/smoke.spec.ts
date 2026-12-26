import { expect, test } from '@playwright/test';
import { observeRuntimeErrors, representativePages } from './fixtures';

for (const target of representativePages) {
  test(`${target.path} が主要コンテンツを描画する`, async ({ page }) => {
    const assertNoRuntimeErrors = observeRuntimeErrors(page);
    const response = await page.goto(target.path);

    expect(response?.ok()).toBeTruthy();
    await expect(page.locator('main')).toHaveCount(1);
    await expect(
      page.locator('main').getByRole('heading', { name: target.heading, exact: false }).first(),
    ).toBeVisible();
    await expect(page.locator('body')).not.toBeEmpty();
    assertNoRuntimeErrors();
  });
}

test('存在しないURLで404案内と復帰リンクを表示する', async ({ page }) => {
  const response = await page.goto('/__e2e_not_found__');

  expect([200, 404]).toContain(response?.status());
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  await expect(page.getByRole('link', { name: /ホーム/ })).toHaveAttribute('href', '/');
});

// 古いブックマーク・壊れたリンクの形。入力した URL を画面に出さず、別のページへ勝手に移さず、分野の入口を出す（M8）
for (const path of ['/docs/old-page-that-never-existed', '/exam/civil-construction-1/guide/removed-article', '/unknown/deep/path', '/%E3%81%82%3Cscript%3E', '/https:/example.com/login'] as const) { // check-e2e-targets:expect-404
  test(`行き先の無い URL ${path} で分野の入口を出す`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    const entrances = page.getByRole('navigation', { name: '分野から探す' }).getByRole('link');
    expect(await entrances.evaluateAll((links) => links.map((a) => a.getAttribute('href')))).toEqual(['/', '/practice', '/standards', '/laws']);
    await expect(page.locator('main')).not.toContainText('example.com');
    await expect(page.locator('main')).not.toContainText('script');
  });
}

// 旧 URL の 301。`public/_redirects`（1,202 行）は Cloudflare Pages が処理するもので
// next.config に redirects() は無いため、dev サーバーでは検査できなかった。その結果
// URL 移行のあと `/category/` `/docs/` を指したままのフィクスチャが「常に 404 で赤」に
// なっても誰も直さない状態が続いた。ビルド成果物を配信する構成になったので、ここで
// 実際に 301 が出ることを固定しておく。
// ここだけは転送元の URL を意図的に叩く。check-e2e-targets はこのマーカーの行を除外する。
for (const [from, to] of [
  ['/category/civil-construction-1', '/exam/civil-construction-1'], // check-e2e-targets:redirect-source
  ['/docs/pe-comprehensive-management-keyword-2026', '/exam/pe-comprehensive-management/guide/keyword-2026'], // check-e2e-targets:redirect-source
] as const) {
  test(`旧URL ${from} が正規URLへ 301 で転送される`, async ({ page }) => {
    const response = await page.goto(from);

    // 追跡後の最終 URL が正規 URL であること（連鎖せず 1 回で着くこと）
    expect(new URL(page.url()).pathname).toBe(to);
    expect(response?.ok()).toBeTruthy();
    const chain = response?.request().redirectedFrom();
    expect(chain, 'リダイレクトが発生していない').not.toBeNull();
    expect(chain?.redirectedFrom(), 'リダイレクトが連鎖している').toBeNull();
  });
}
