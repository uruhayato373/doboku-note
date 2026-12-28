import { expect, test, type Page } from '@playwright/test';
import studyGoals from '../src/config/study-goals.json' with { type: 'json' };

// 学習者の一続きの操作（DN-1563 E2・E4）。離脱 → 再開 → 解説 → 次の問題、別の資格と混ざらない、保存できない端末でも学習できること。
const KEY = 'dn:resume:v1';
const PAPER = '/exam/civil-construction-1/primary/r08-a';
const SLUG = 'civil-construction-1-primary-r08-a';
const Q12 = '問題-no12';

const home = (page: Page) => page.locator('#resume-home');
const saved = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);

// WebKit は、画面を移ると止まった先読みを「access control checks」の例外として出す。画面の不具合ではない
const collectErrors = (page: Page, errors: string[]) => page.on('pageerror', (e) => { if (!e.message.includes('due to access control checks')) errors.push(e.message); });

async function openAnswer(page: Page, id: string) {
  const summary = page.locator(`xpath=//*[@id="${id}"]/following::summary[contains(., "解答")][1]`);
  await summary.scrollIntoViewIfNeeded();
  await summary.click();
  return summary;
}

test('1級: 問題を解く → 離脱 → トップから同じ問題へ → 解説 → 次の1件。2級には混ざらない', async ({ page }) => {
  await page.goto('/');
  await expect(home(page)).toBeHidden();
  await page.goto(`${PAPER}#${Q12}`);
  await openAnswer(page, Q12);
  await expect.poll(() => saved(page)).toContain('no12');

  await page.goto('/');
  await expect(home(page)).toBeVisible();
  await expect(home(page)).toContainText('問12');
  await expect(home(page).getByRole('link')).toHaveCount(1);
  await home(page).getByRole('link').click();
  await expect.poll(() => decodeURIComponent(page.url())).toContain(`${PAPER}#${Q12}`);
  const heading = page.locator(`[id="${Q12}"]`);
  await expect.poll(async () => { const box = (await heading.boundingBox())!; const header = (await page.locator('header').first().boundingBox())!; return box.y >= header.y + header.height - 1 && box.y < page.viewportSize()!.height; }).toBe(true);

  // 周りの段落が実寸へ置き換わった後も、見出しは追従ヘッダーのすぐ下に残る（スマホで 220px うしろへずれていた）
  await page.waitForTimeout(1500);
  expect((await heading.boundingBox())!.y).toBeGreaterThan(55);
  expect((await heading.boundingBox())!.y).toBeLessThan(140);

  await page.goBack();
  await expect(home(page)).toBeVisible();
  await page.goto('/exam/civil-construction-2');
  await expect(page.locator('[id^="resume-"]')).toBeHidden();
  await page.goto('/exam/civil-construction-1');
  await expect(page.locator('[id^="resume-"]')).toContainText('問12');

  await page.goto(PAPER);
  const next = page.locator('.ad-guard-next').first();
  await expect(next.getByRole('link')).toHaveAttribute('href', /^\/exam\/civil-construction-1\//);
});

test('最後の問題まで進んだら次の1件を出し、履歴を消すと演習の記録だけが残る', async ({ page }) => {
  await page.goto(PAPER);
  const version = await page.evaluate(async (slug) => (await (await fetch('/resume/civil-construction-1.json')).json()).docs[slug], SLUG);
  await page.evaluate(([k, v]) => { localStorage.setItem(k!, v!); localStorage.setItem('dnq:civil-1:wrong', '["x"]'); }, [KEY, JSON.stringify([{ c: 'civil-construction-1', s: SLUG, r: version.r, t: Date.now(), h: Object.keys(version.q).at(-1), d: 1 }])]);
  await page.goto('/');
  await expect(home(page)).toContainText('最後まで進みました');
  await expect(home(page).getByRole('link')).toHaveAttribute('href', version.n[0]);
  await home(page).locator('summary').click();
  await page.getByRole('button', { name: '履歴を消す' }).click();
  await expect(home(page).getByRole('status')).toContainText('消しました');
  expect(await page.evaluate((k) => [localStorage.getItem(k), localStorage.getItem('dnq:civil-1:wrong')], KEY)).toEqual([null, '["x"]']);
  await page.reload();
  await expect(home(page)).toBeHidden();
});

test('同じ記事を開き直しただけでは、残した問題の位置を先頭で上書きしない', async ({ page }) => {
  await page.goto(`${PAPER}#${Q12}`);
  await openAnswer(page, Q12);
  await expect.poll(() => saved(page)).toContain('no12');
  await page.goto('/');
  await page.goto(PAPER);
  // 記録は 4 秒とどまると残る
  await page.waitForTimeout(5000);
  expect(await saved(page)).toContain('no12');
});

test('途中の演習も続きに出し、履歴を消すと一緒に消える。解き終えた組は出さない', async ({ page }) => {
  await page.goto('/');
  const set = (answers: object) => page.evaluate((a) => localStorage.setItem('dnq:civil-1:quick', JSON.stringify({ ids: ['a', 'b'], answers: a })), answers);
  await set({ a: 1, b: 2 });
  await page.reload();
  await expect(home(page)).toBeHidden();
  await set({ a: 1 });
  await page.reload();
  await expect(home(page)).toContainText('残り1問から再開する');
  await home(page).locator('summary').click();
  await page.getByRole('button', { name: '履歴を消す' }).click();
  await page.reload();
  await expect(home(page)).toBeHidden();
});

test('資格ページの目的別の入口は、同じページにある節へ着く', async ({ request }) => {
  let checked = 0;
  for (const [slug, stages] of Object.entries(studyGoals.goals)) {
    const anchors = Object.values(stages).map((g) => g.href).filter((h) => h.startsWith('#'));
    if (!anchors.length) continue;
    const html = await (await request.get(`/exam/${slug}`)).text();
    for (const anchor of anchors) { expect(html, `${slug} に ${anchor} が無い`).toContain(`id="${anchor.slice(1)}"`); checked += 1; }
  }
  expect(checked).toBeGreaterThan(10);
});

const DAY = 86_400_000;
const row = (over: object) => JSON.stringify([{ c: 'civil-construction-1', s: SLUG, r: 'x', t: Date.now(), h: Q12, ...over }]);
for (const [name, value] of [
  ['期限切れ', () => row({ t: Date.now() - 100 * DAY })],
  ['壊れた値', () => '{"a":'],
  ['外の URL の混入', () => row({ s: 'https://example.com/' })],
  ['無くなった記事', () => row({ s: 'civil-construction-1-no-such-page' })],
] as const) {
  test(`続きを出さない: ${name}`, async ({ page }) => {
    const errors: string[] = [];
    collectErrors(page, errors);
    await page.goto('/');
    await page.evaluate(([k, v]) => localStorage.setItem(k!, v!), [KEY, value()]);
    await page.reload();
    await expect(home(page)).toBeHidden();
    await expect(page.locator('main').getByRole('combobox').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('設問の並びが変わった記事は、違う問題を開かず記事の最初を開く', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(([k, v]) => localStorage.setItem(k!, v!), [KEY, row({ r: 'oldver' })]);
  await page.reload();
  await expect(home(page)).toContainText('最初から開く');
  await expect(home(page).getByRole('link')).toHaveAttribute('href', PAPER);
});

test('保存を拒否する端末でも、トップと過去問が使える', async ({ page }) => {
  const errors: string[] = [];
  collectErrors(page, errors);
  await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } }); });
  await page.goto('/');
  await expect(home(page)).toBeHidden();
  await page.goto(`${PAPER}#${Q12}`);
  const summary = await openAnswer(page, Q12);
  await expect(summary.locator('xpath=..')).toHaveAttribute('open', '');
  expect(errors).toEqual([]);
});

test('保存しない設定は、プライバシーポリシーの画面で戻せる', async ({ page }) => {
  await page.goto('/privacy#learning-history');
  await page.getByRole('button', { name: '再開履歴を保存しない' }).click();
  await page.goto(`${PAPER}#${Q12}`);
  await openAnswer(page, Q12);
  expect(await saved(page)).toBeNull();
  await page.goto('/privacy#learning-history');
  await page.getByRole('button', { name: '再開履歴を保存する' }).click();
  await page.goto(`${PAPER}#${Q12}`);
  await openAnswer(page, Q12);
  await expect.poll(() => saved(page)).toContain('no12');
});

test('測量士と測量士補: 資格トップで受ける区分の問題へ別々に進める', async ({ page }) => {
  await page.goto('/exam/surveyor');
  const goals = page.locator('.ad-guard-goals');
  const surveyor = goals.getByRole('link', { name: /^測量士の過去問/ });
  const assistant = goals.getByRole('link', { name: /^測量士補の過去問/ });
  const [a, b] = [await surveyor.getAttribute('href'), await assistant.getAttribute('href')];
  expect(a).not.toBe(b);
  for (const [link, href, year] of [[surveyor, a, /午前|午後/], [assistant, b, /測量士補|令和/]] as const) {
    await link.click();
    const section = page.locator(`[id="${href!.slice(1)}"]`);
    await expect(section).toBeInViewport();
    await expect(section).toContainText(year);
  }
});

for (const [slug, audience] of [['pe-construction', '建設部門'], ['pe-comprehensive-management', '総合技術監理部門'], ['pe-water-supply', '上下水道部門']] as const) {
  test(`教材の画像を読めなくても、${audience}の教材だと文字で分かる`, async ({ page }) => {
    await page.route(/\.(webp|png|jpe?g|avif)(\?|$)/, (route) => route.abort());
    await page.goto(`/links#exam-${slug}`);
    const card = page.locator(`#exam-${slug}`);
    await expect(card.getByRole('heading', { level: 2 })).toContainText(audience);
    const links = card.locator('a[data-cta="note"]:visible');
    expect(await links.count()).toBeGreaterThan(0);
    for (const text of await links.allTextContents()) expect(text).toMatch(/note・/);
    // 買う前の見本: 開閉の中に置き、行き先は同じサイトの無料の記事
    await card.locator('summary', { hasText: '買う前に無料で試す' }).click();
    const sample = card.locator('a[data-cta-label^="sample-"]').first();
    await expect(sample).toHaveAttribute('href', /^\/exam\//);
    await sample.click();
    await expect(page).toHaveURL(/\/exam\//);
    await expect(page.locator('article').first()).toBeVisible();
  });
}

test('記述: 1題を書く → 考え方 → 見本 → 直す前と直した後 → 教材は販売ページの手前まで', async ({ page }) => {
  await page.goto('/exam/pe-water-supply/guide/hissu-kamoku');
  const practice = page.locator('#practice-water-required');
  await practice.locator('textarea').fill('【施設の規模の観点】使用水量が減っている。');
  await expect(practice).toContainText(/\d+\s*字/);
  for (const name of ['考え方を開く', '見本で足りない点を確かめる', '直す前と直した後を見比べる']) {
    const summary = practice.locator('summary', { hasText: name });
    await summary.click();
    await expect(summary.locator('xpath=..')).toHaveAttribute('open', '');
  }
  await expect(practice.getByRole('link', { name: '選択科目の書き方も確かめる' })).toHaveAttribute('href', /^\/exam\/pe-water-supply\//);
  await practice.locator('summary', { hasText: '教材の収録内容' }).click();
  await expect(practice).toContainText('この教材が合わない人');
  // 販売ページへの入口は記事の下の案内 1 か所。行き先だけを確かめ、開かない
  const product = page.locator('a[data-cta="note"][data-cta-label^="pe-water-required-magazine"]').first();
  await expect(product).toHaveAttribute('href', /^https:\/\/note\.com\/dobokunote\//);
  await expect(product).toHaveAttribute('target', '_blank');
});

test('実務 → 基準の原文 → 戻って確認問題: 実務の記事から離れても同じ記事へ戻れる', async ({ page }) => {
  await page.goto('/practice/asphalt-pavement-control');
  const article = page.locator('article').first();
  const standard = article.locator('a[href^="/standards/mlit/common/"]').first();
  await standard.scrollIntoViewIfNeeded();
  await standard.click();
  await expect(page).toHaveURL(/\/standards\/mlit\/common\/3-2-6/);
  await expect(page.locator('main h1')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/practice\/asphalt-pavement-control/);
  // 確認問題は設問の見出しへ着く（年度のページの先頭ではない）
  const question = article.locator('a[href*="pavement/past-exams/"][href*="#"]').first();
  await question.scrollIntoViewIfNeeded();
  const id = decodeURIComponent((await question.getAttribute('href'))!.split('#')[1]!);
  await question.click();
  await expect(page).toHaveURL(/\/exam\/pavement\/past-exams\//);
  await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
});

// 検索の索引（Pagefind）はビルドで作る。開発サーバーには無い
test('検索から行政書士の過去問を開く: 年度を題名と図の両方で見分け、選んだ年度へ着く', async ({ page }) => {
  test.skip(!!process.env.E2E_DEV, '検索の索引はビルドした out にだけある');
  await page.goto('/search?q=' + encodeURIComponent('行政書士 過去問 令和6年度'));
  const results = page.locator('[data-cta-label="search-results"] > a[href^="/exam/administrative-scrivener/"]');
  await expect(results.first()).toBeVisible();
  const rows = await results.evaluateAll((links) => links.map((a) => ({
    href: a.getAttribute('href')!, title: a.querySelector('h3')?.textContent ?? '', tile: a.querySelector('[data-thumb-tile="year"] text')?.textContent ?? '',
  })));
  const years = rows.filter((r) => /r\d{2}/.test(r.href));
  expect(years.length).toBeGreaterThan(0);
  for (const { href, title, tile } of years) {
    const year = Number(href.match(/r(\d{2})/)![1]);
    expect(title).toContain(`令和${year}年度`);
    expect(tile).toBe(`R${year}`);
  }
  const target = results.first();
  await expect(target.locator('h3')).toContainText('令和6年度');
  await target.click();
  await expect(page).toHaveURL(/administrative-scrivener\/.*r06/);
  await expect(page.locator('main h1')).toContainText('令和6年度');
});

test('再開の一覧の返事が来ないときは、確かめ中の枠を閉じて学習を始められる。記録は消さない', async ({ page }) => {
  await page.goto(`${PAPER}#${Q12}`);
  await openAnswer(page, Q12);
  await expect.poll(() => saved(page)).toContain('no12');
  await page.route('**/resume/*.json', () => { /* 返事をしない */ });
  await page.goto('/');
  await expect(home(page)).toContainText('確かめています');
  await expect(home(page)).toBeHidden({ timeout: 9_000 });
  expect(await saved(page)).toContain('no12');
});
