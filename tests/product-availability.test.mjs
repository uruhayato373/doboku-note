// 販売の状態（O4）。守りたい事故: 終了・停止・状態不明の商品を販売中として案内する／戻り先の無い行き止まりになる。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PRODUCT_STATES, PRODUCT_STATE_MESSAGES, productStateOf } from '../src/lib/product-availability.mjs';

const { products } = JSON.parse(readFileSync('config/products.json', 'utf8'));
const note = (catalog) => productStateOf({ channel: 'note', catalog });
const coconala = (catalog) => productStateOf({ channel: 'coconala', catalog });

test('5つの状態を分け、販売中以外には説明がある', () => {
  assert.equal(note({ published: true, noteUrl: 'u' }), 'available');
  assert.equal(note({ published: true, noteUrl: 'u', shelvedAt: '2026-01-01' }), 'ended');
  assert.equal(note({ published: false, noteUrl: '' }), 'unknown');
  assert.equal(productStateOf(undefined), 'unknown');
  assert.equal(coconala({ status: 'listed', serviceUrl: 'u' }), 'available');
  assert.equal(coconala({ status: 'listed', serviceUrl: '' }), 'unknown');
  assert.equal(coconala({ status: 'full' }), 'full');
  assert.equal(coconala({ status: 'paused', pauseReason: 'absence' }), 'paused');
  assert.equal(coconala({ status: 'paused', pauseReason: 'retired' }), 'ended');
  assert.equal(coconala({ status: 'paused' }), 'unknown');
  for (const state of PRODUCT_STATES) assert.equal(Boolean(PRODUCT_STATE_MESSAGES[state]), state !== 'available', state);
});

test('記事の教材カードの参照は全件が台帳にあり、状態を数えられる', (t) => {
  const rows = new Map(products.map((p) => [p.id, p]));
  const count = Object.fromEntries(PRODUCT_STATES.map((s) => [s, 0]));
  for (const file of readdirSync('content/site', { recursive: true }).filter((f) => f.endsWith('article.mdx'))) {
    for (const [, id] of readFileSync(`content/site/${file}`, 'utf8').matchAll(/<MagazineCard[^>]*\bid="([^"]+)"/gu)) {
      assert.ok(rows.has(id), `${file} ${id}`);
      count[productStateOf(rows.get(id))] += 1;
    }
  }
  t.diagnostic(JSON.stringify(count));
  assert.ok(count.available > 100, JSON.stringify(count));
});
