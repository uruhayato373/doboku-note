import { expect, test } from '@playwright/test';

// 記事の中の操作: 節→同じ論点の 3 問→元の節、採点のあとの進み方、見出しへのリンクのコピー
const TOPICS = [
  { article: '/exam/civil-construction-1/textbook/embankment', back: '締固めの節に戻る', heading: '締固めの目的と品質規定方式' },
  { article: '/exam/pe-first-stage/guide/construction-subject', back: '力学系12問の節に戻る', heading: '土質・構造力学・鋼構造・コンクリート-力学系12問の傾向' },
];

for (const t of TOPICS) {
  test(`${t.article}: 節から 3 問を解き、途中の再読み込みでも続きから、元の節へ戻る`, async ({ page }) => {
    await page.goto(t.article);
    await page.getByRole('link', { name: /3問を解く/ }).click();
    await expect(page.getByText(/問 1 \/ 3/)).toBeVisible();
    const pick = () => page.locator('main button').filter({ has: page.locator('span', { hasText: /^1$/ }) }).first().click();
    await pick();
    await expect(page.getByRole('button', { name: /次の問題/ })).toBeVisible();
    await page.reload();
    await expect(page.getByText(/問 2 \/ 3/)).toBeVisible();
    await pick();
    await page.getByRole('button', { name: /次の問題/ }).click();
    await pick();
    await page.getByRole('button', { name: '結果を見る' }).click();
    await expect(page.getByText('/ 3 問正解')).toBeVisible();
    await page.getByRole('link', { name: t.back }).click();
    await expect.poll(() => decodeURIComponent(new URL(page.url()).hash)).toBe(`#${t.heading}`);
    await expect(page.locator(`[id="${t.heading}"]`)).toBeInViewport();
  });
}

test('採点のあとの進み方: 選んだ道だけを出し、復習リストは端末に残り、外へ送らない', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => { sent.push(`${r.url()} ${r.postData() ?? ''}`); });
  await page.goto('/exam/concrete-engineer/guide/r08-answers');
  const box = page.getByRole('region', { name: '採点のあとの進み方' });
  await box.getByRole('button', { name: '結果を待つ' }).click();
  await expect(box.getByRole('link', { name: '合格発表までの流れ' })).toBeVisible();
  await box.getByRole('button', { name: '苦手を復習' }).click();
  await expect(box.getByRole('link', { name: '合格発表までの流れ' })).toHaveCount(0);
  await box.getByLabel('配合設計の過去問').check();
  await page.reload();
  await expect(box.getByText('自分の復習リスト')).toBeVisible();
  await expect(box.getByRole('link', { name: '配合設計の過去問' })).toBeVisible();
  expect(sent.filter((s) => s.includes('dn-result-review'))).toEqual([]);
  await box.getByRole('button', { name: 'リストを消す' }).click();
  await page.reload();
  await expect(box.getByText('自分の復習リスト')).toHaveCount(0);
});

for (const [path, count] of [['/exam/civil-construction-1/primary/r07-a', 30], ['/exam/civil-construction-1/guide/1-vs-2', 1], ['/practice/river-area-permits', 1]] as const) {
  test(`${path}: 見出しへのリンクに計測の印と入力が混ざらない`, async ({ page }) => {
    await page.goto(`${path}?utm_source=test&q=secret`);
    await page.getByText(/へのリンクと出典をコピー/).click();
    const select = page.getByLabel(/^共有する(問題|表)$/);
    expect(await select.locator('option').count()).toBeGreaterThanOrEqual(count);
    const text = page.getByLabel('共有するリンクと出典');
    await expect(text).toHaveValue(new RegExp(`https://[^\\s]+${path}#`));
    await expect(text).not.toHaveValue(/utm_|secret|localhost/);
    const id = await select.inputValue();
    await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
  });
}
