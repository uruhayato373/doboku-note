// 教材の見本と購入後の案内（H2・L7・L8）。守りたい事故: 無い記事へ送る／販売していない商品を案内する／価格の直書き／照合していないのに訂正なしと出す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { toDataUrl } from './lib/load-ts.mjs';
import { productStateOf } from '../src/lib/product-availability.mjs';

const { PRACTICE_SAMPLES } = await import(toDataUrl('src/lib/practice-samples.ts'));
const { AFTER_PURCHASE } = await import(toDataUrl('src/lib/after-purchase.ts'));
const { products } = JSON.parse(readFileSync('config/products.json', 'utf8'));
const rows = new Map(products.map((p) => [p.id, p]));
const DOMAINS = ['pe-construction', 'pe-comprehensive-management', 'concrete-chief-engineer', 'civil-construction-1', 'civil-construction-2'];
const fileOf = (doc) => {
  const domain = DOMAINS.find((d) => doc.startsWith(`${d}-`));
  return `content/site/${domain}/${doc.slice(domain.length + 1)}/article.mdx`;
};

test('4つの見本は販売中の商品を指し、記事に1回ずつ置かれ、価格を直書きしない', () => {
  const pages = ['pe-construction/guide-required-essay', 'pe-comprehensive-management/essay-exam-strategy',
    'concrete-chief-engineer/guide-essay', 'civil-construction-2/secondary-experience-writing-examples'];
  const source = pages.map((p) => readFileSync(`content/site/${p}/article.mdx`, 'utf8')).join('\n');
  const samples = Object.entries(PRACTICE_SAMPLES);
  assert.equal(samples.length, 4);
  for (const [id, s] of samples) {
    assert.equal(source.split(`<PracticeSample id="${id}" />`).length - 1, 1, id);
    assert.equal(productStateOf(rows.get(s.productId)), 'available', s.productId);
    assert.ok(existsSync(fileOf(s.again.doc)), s.again.doc);
    assert.ok(s.notFor.length >= 2, id);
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
