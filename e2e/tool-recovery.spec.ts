import { expect, test, type Page } from '@playwright/test';

// 道具と見本の「戻る・消す・やり直す・印刷する」（L7・M5・N1・N3・N4・N8）

test('L7: 見本から次の教材へ進んで戻ると、見本の続きが読める', async ({ page }) => {
  await page.goto('/exam/civil-construction-2/secondary/experience-writing-examples');
  const sample = page.locator('[data-practice-sample]');
  const next = sample.locator('a[data-cta-label^="again-"]');
  await next.scrollIntoViewIfNeeded();
  const url = page.url();
  await next.click();
  await expect(page).not.toHaveURL(url);
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(sample.getByText('次に進む（買わずに続けてもかまいません）')).toBeInViewport();
});

test('M5: 入力を消すと、選択と結果が残らない', async ({ page }) => {
  await page.goto('/tools/readiness-check');
  await page.getByLabel('この単元は一通り学習した').first().check();
  await page.locator('fieldset input[type="radio"]').first().check();
  await page.getByRole('button', { name: '最初に学ぶ単元を見る' }).click();
  await expect(page.locator('[data-print-sheet]')).toBeVisible();
  await page.getByRole('button', { name: '入力を消す' }).click();
  await expect(page.locator('main input:checked')).toHaveCount(0);
  await expect(page.locator('[data-print-sheet]')).toHaveCount(0);
});

test.describe('N1: 練習用紙の印刷', () => {
  const sheet = '/tools/kakomon-quiz/print?exam=civil-1&n=50&set=1';

  test('解答は別紙で改ページし、問題面に正答・広告・ヘッダーが出ない', async ({ page }) => {
    await page.goto(sheet);
    const questions = page.locator('section[aria-labelledby="sheet-questions"]');
    const answers = page.locator('[data-print-answers]');
    await expect(questions.locator('tbody tr')).toHaveCount(50);
    await expect(answers).toBeHidden();
    await page.emulateMedia({ media: 'print' });
    await expect(answers).toBeVisible();
    await expect(answers).toHaveCSS('break-before', 'page');
    await expect(questions.locator('tbody tr').first()).toHaveCSS('break-inside', 'avoid');
    await expect(questions).not.toContainText('正答');
    await expect(page.locator('[data-print-root] ins.adsbygoogle:visible, [data-print-root] a[href*="note.com"]')).toHaveCount(0);
    await expect(page.locator('ins.adsbygoogle:visible')).toHaveCount(0);
    await expect(page.locator('header:visible, footer:visible')).toHaveCount(0);
    const pdf = await page.pdf({ preferCSSPageSize: true });
    // 解答用紙と別紙で 2 枚以上になる
    expect((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });

  test('別紙を外すと、紙に正答が出ない', async ({ page }) => {
    await page.goto(sheet);
    await page.getByLabel('答え合わせ用の別紙も印刷する').uncheck();
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('[data-print-answers]')).toBeHidden();
  });
});

test('N3: 答案の書き直しは消去で空になり、戻っても本文が残らない', async ({ page }) => {
  await page.goto('/tools/answer-rewrite');
  const before = page.locator('#draft-before');
  const after = page.locator('#draft-after');
  await before.fill('初稿の本文。');
  await after.fill('改稿の本文。');
  await page.getByRole('button', { name: '消去' }).click();
  await expect(before).toHaveValue('');
  await expect(after).toHaveValue('');

  await before.fill('戻る前の本文。');
  await page.goto('/tools');
  await page.goBack();
  await expect(before).toHaveValue('');
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).not.toContain('戻る前の本文');
});

const setVisibility = (page: Page, state: 'hidden' | 'visible') => page.evaluate((value) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);

test('N4: キーボードで進め、画面を離れた間は数えず、やり直すと 0 から数える', async ({ page }) => {
  await page.clock.install();
  await page.goto('/tools/oral-practice');
  const press = async (name: string, key = 'Enter') => {
    const button = page.getByRole('button', { name, exact: true });
    await button.focus();
    await button.press(key);
  };
  await press('最初の質問を始める');
  const heading = page.getByRole('heading', { name: /^質問/ });
  await expect(heading).toBeFocused();
  const question = await heading.textContent();
  const timer = page.getByRole('timer');
  await page.clock.runFor(5_000);
  await expect(timer).toContainText('0:05');

  await setVisibility(page, 'hidden');
  await page.clock.runFor(60_000);
  await setVisibility(page, 'visible');
  await expect(page.getByText('画面を離れたので時間を止めました。', { exact: false })).toBeVisible();
  await expect(timer).toContainText('0:05');
  await press('再開', 'Space');
  await page.clock.runFor(3_000);
  await expect(timer).toContainText('0:08');

  await press('この質問をやり直す');
  await expect(timer).toContainText('0:00');
  await expect(heading).toHaveText(question!);
  await press('中止して設定へ');
  await expect(page.getByRole('heading', { name: '練習の設定' })).toBeFocused();
});

test('N8: 生徒用の紙には解答が出ず、講師用だけに出る（印刷は黒字）', async ({ page }) => {
  await page.goto('/tools/lesson-sheets');
  const sheet = page.locator('[data-print-root]');
  const lessons = page.getByRole('button', { name: /^.+: / });
  const count = await lessons.count();
  expect(count).toBeGreaterThanOrEqual(2);
  for (let i = 0; i < count; i += 1) {
    await lessons.nth(i).click();
    await page.getByRole('button', { name: '講師用（解答と解説）' }).click();
    await expect(sheet.getByText('解答:', { exact: false }).first()).toBeVisible();
    await page.getByRole('button', { name: '生徒用' }).click();
    await page.emulateMedia({ media: 'print' });
    await expect(sheet).not.toContainText('解答:');
    await expect(sheet.locator('h2')).toHaveCSS('color', 'rgb(0, 0, 0)');
    await page.emulateMedia({ media: 'screen' });
  }
});

test('O2: 動画や投稿から確認票へ直接来ると、折りたたみが開いて選べる', async ({ page }) => {
  await page.goto('/links?utm_source=line&utm_medium=message#tensaku-check');
  const check = page.locator('#tensaku-check');
  await expect(check.getByLabel('申し込みを考えているサービス')).toBeVisible();
  await check.getByLabel('申し込みを考えているサービス').selectOption({ index: 1 });
  await expect(check).toContainText('申し込む前に、次の');
});
