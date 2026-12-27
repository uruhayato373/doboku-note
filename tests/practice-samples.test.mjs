// 教材の見本と購入後の案内（H2・L7・L8）。守りたい事故: 無い記事へ送る／販売していない商品を案内する／価格の直書き／照合していないのに訂正なしと出す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { loadTsModule, toDataUrl } from './lib/load-ts.mjs';
import { examYearLabel } from '../src/lib/exam-year.mjs';
import { productStateOf } from '../src/lib/product-availability.mjs';

const { getPublicDocPath } = await loadTsModule('src/lib/content-routes.ts');
const { PRACTICE_SAMPLES } = await import(toDataUrl('src/lib/practice-samples.ts'));
const { AFTER_PURCHASE } = await import(toDataUrl('src/lib/after-purchase.ts'));
const { products } = JSON.parse(readFileSync('config/products.json', 'utf8'));
const rows = new Map(products.map((p) => [p.id, p]));
const DOMAINS = ['pe-construction', 'pe-comprehensive-management', 'concrete-chief-engineer', 'civil-construction-1', 'civil-construction-2', 'pavement', 'pipe-work', 'rccm', 'pe-water-supply'];
const fileOf = (doc) => {
  const domain = DOMAINS.find((d) => doc.startsWith(`${d}-`));
  return `content/site/${domain}/${doc.slice(domain.length + 1)}/article.mdx`;
};

test('10の見本は販売中の商品を指し、記事に1回ずつ置かれ、価格を直書きしない', () => {
  const pages = ['pe-construction/guide-required-essay', 'pe-comprehensive-management/essay-exam-strategy',
    'concrete-chief-engineer/guide-essay', 'civil-construction-2/secondary-experience-writing-examples', 'pavement/guide-keiken-kijutsu', 'pipe-work/guide-sekou-kijutsu',
    'rccm/guide-mondai1-keiken-ronbun', 'pe-water-supply/guide-hissu-kamoku', 'pe-construction/koutou-shiken', 'pe-comprehensive-management/koutou-shiken'];
  const source = pages.map((p) => readFileSync(`content/site/${p}/article.mdx`, 'utf8')).join('\n');
  const samples = Object.entries(PRACTICE_SAMPLES);
  assert.equal(samples.length, 10);
  for (const [id, s] of samples) {
    assert.equal(source.split(`<PracticeSample id="${id}" />`).length - 1, 1, id);
    assert.equal(productStateOf(rows.get(s.productId)), 'available', s.productId);
    assert.ok(existsSync(fileOf(s.again.doc)), s.again.doc);
    assert.ok(s.notFor.length >= 2, id);
    assert.match(s.source, /架空|練習|要旨/u, `${id}: 実際の出題と読める`);
    assert.doesNotMatch(JSON.stringify(s), /[¥￥]\s?\d|\d[\d,]*円|返金|割引|必ず合格/u, id);
  }
});

test('購入後の案内は実在する無料解説へ戻り、未照合を訂正なしと表示しない', () => {
  let chapters = 0;
  for (const item of AFTER_PURCHASE) {
    assert.ok(rows.has(item.productId), item.productId);
    if (item.correction.state === 'unverified') assert.match(item.correction.text, /未照合/u);
    if (item.correction.state === 'corrected') {
      assert.ok(item.correction.checkedAt && item.correction.records?.length, item.productId);
      for (const r of item.correction.records) assert.ok(r.date <= item.correction.checkedAt && r.check.length > 10, r.where);
    }
    for (const c of item.chapters) { assert.ok(existsSync(fileOf(c.doc)), c.doc); chapters += 1; }
  }
  assert.equal(chapters, 11);
});

// L8: 訂正の状態（訂正あり・訂正なし・確認待ち）ごとの表示の条件。「訂正なし」は照合した日なしには出せない
const correctionProblems = ({ state, text, checkedAt, records }) => {
  if (state === 'unverified') return /未照合/u.test(text) && !/訂正はありません|訂正なし/u.test(text) && !records?.length ? [] : ['確認待ちが訂正なしに読める'];
  if (state === 'none') return checkedAt && /訂正はありません|訂正はない/u.test(text) && !records?.length ? [] : ['訂正なしの根拠がない'];
  if (state === 'corrected') {
    return checkedAt && records?.length && records.every((r) => r.date <= checkedAt && /PDF/u.test(r.check)) ? [] : ['訂正ありの版の確かめ方がない'];
  }
  return ['知らない状態'];
};

test('L8: 訂正の3つの状態は条件を満たすものだけ通り、旧版の確かめ方を持つ', () => {
  assert.ok(AFTER_PURCHASE.length >= 2);
  for (const item of AFTER_PURCHASE) assert.deepEqual(correctionProblems(item.correction), [], item.productId);
  const ok = { state: 'none', text: '訂正はありません。', checkedAt: '2026-12-26' };
  assert.deepEqual(correctionProblems(ok), []);
  assert.deepEqual(correctionProblems({ state: 'unverified', text: '配布PDFとは未照合です。' }), []);
  assert.equal(correctionProblems({ ...ok, checkedAt: undefined }).length, 1);
  assert.equal(correctionProblems({ state: 'unverified', text: '訂正はありません（未照合）。' }).length, 1);
  assert.equal(correctionProblems({ state: 'corrected', text: '訂正があります。', checkedAt: '2026-12-26', records: [] }).length, 1);
});

test('L8: 別の年度・リンク移行でも正しい無料解説へ戻り、販売終了の商品でも学習の案内は残る', () => {
  const redirected = new Set(readFileSync('public/_redirects', 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/u)[0]));
  let checked = 0;
  for (const item of AFTER_PURCHASE) {
    for (const c of item.chapters) {
      const path = getPublicDocPath(c.doc);
      assert.match(path, /^\/(exam|practice)\//u, c.doc);
      assert.ok(!redirected.has(path), `転送される旧URL: ${path}`);
      // 年度の章は、同じ年度の記事へ戻る（別の年度の問題へ送らない）
      const year = /-(r\d\d)-/u.exec(c.doc)?.[1];
      if (year) assert.equal(c.label, examYearLabel(year), c.doc);
      // 商品の販売状態に左右されないよう、戻り先は無料の解説だけで販売ページを指さない
      assert.doesNotMatch(JSON.stringify(c) + item.order, /note\.com|coconala\.com|https?:/u, c.doc);
      checked += 1;
    }
  }
  assert.ok(checked >= 11, String(checked));
});
