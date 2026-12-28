import { expect, test, type Page } from '@playwright/test';

// 広告で分けない区間（src/config/ad-guard.ts）に手動の枠が無いことと、区間の前後に自動広告の大きさの模擬枠が入っても
// 区間が分かれず、隠れず、操作できること。広告は要求しない。自動広告の実際の配信・管理画面の除外の効き目はここでは分からない。
const PAGES: readonly { path: string; zones: readonly string[] }[] = [
  { path: '/', zones: ['header', 'hero', 'search', 'exams'] },
  { path: '/search', zones: ['header', 'search'] },
  { path: '/exam/civil-construction-1', zones: ['header', 'goals'] },
  { path: '/exam/civil-construction-1/primary/r08-a', zones: ['header', 'questions', 'answer', 'next'] },
  { path: '/exam/civil-construction-1/guide/difficulty', zones: ['header', 'next'] },
  { path: '/tools/kakomon-quiz', zones: ['header', 'tool'] },
];

const insertFake = (page: Page, zone: string, where: 'beforebegin' | 'afterend') => page.evaluate(([name, at]) => {
  const target = document.querySelector(`.ad-guard-${name}`)!;
  const ad = document.createElement('div');
  ad.className = 'fake-auto-placed';
  ad.style.cssText = 'height:280px;width:100%;clear:both;background:repeating-linear-gradient(45deg,#ddd 0 8px,#eee 8px 16px)';
  target.insertAdjacentElement(at as InsertPosition, ad);
}, [zone, where] as const);

for (const { path, zones } of PAGES) {
  test(`守る区間に広告の枠が無く、前後に広告が遅れて入っても崩れない: ${path}`, async ({ page }) => {
    await page.goto(path);
    for (const zone of zones) {
      const area = page.locator(`.ad-guard-${zone}`).first();
      await expect(area, `${zone} が無い`).toBeAttached();
      expect(await page.locator(`.ad-guard-${zone} [data-adsense]`).count(), `${zone} の中に手動の枠`).toBe(0);
      const before = (await area.boundingBox())!;
      await insertFake(page, zone, 'beforebegin');
      await insertFake(page, zone, 'afterend');
      const result = await page.evaluate((name) => {
        const el = document.querySelector(`.ad-guard-${name}`)!;
        const r = el.getBoundingClientRect();
        const overlap = [...document.querySelectorAll('.fake-auto-placed')].some((ad) => {
          const a = ad.getBoundingClientRect();
          return Math.min(a.right, r.right) - Math.max(a.left, r.left) > 1 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 1;
        });
        return { width: r.width, height: r.height, overlap, inside: el.querySelectorAll('.fake-auto-placed').length, sideways: document.documentElement.scrollWidth - innerWidth };
      }, zone);
      expect(result.overlap, `${zone} に重なる`).toBe(false);
      expect(result.inside).toBe(0);
      expect(Math.abs(result.width - before.width), `${zone} の幅が変わる`).toBeLessThan(2);
      expect(Math.abs(result.height - before.height), `${zone} の高さが変わる`).toBeLessThan(2);
      expect(result.sideways).toBeLessThanOrEqual(0);
      await page.evaluate(() => document.querySelectorAll('.fake-auto-placed').forEach((ad) => ad.remove()));
    }
  });
}

test('アンカー広告の大きさの帯が下にあっても、トップの検索と先頭の資格を押せる', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const ad = document.createElement('div');
    ad.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:100px;background:#ddd;z-index:2147483647';
    document.body.append(ad);
    document.body.style.paddingBottom = '100px';
  });
  const first = page.locator('.ad-guard-exams a').first();
  await first.scrollIntoViewIfNeeded();
  const input = page.locator('.ad-guard-hero input');
  await input.fill('締固め');
  await expect(input).toHaveValue('締固め');
  const box = (await first.boundingBox())!;
  const hit = await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x!, y!)?.closest('.ad-guard-exams a')), [box.x + box.width / 2, box.y + box.height / 2]);
  expect(hit).toBe(true);
});
