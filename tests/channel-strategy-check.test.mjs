// チャネル設計（config/channel-strategy.json）の価格の写しの照合。
// 2026-11-30 に note の価格とココナラの出品を作り替えたとき、fourP.price・fourC.cost の文が古いまま、どの検査も落ちなかった。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actualPriceBands, actualPrices, bundleBodyArticles, channelPriceMismatches, yenTokens } from '../scripts/lib/channel-strategy-check.mjs';
import { readDataset } from '../scripts/lib/dataset-io.mjs';
import { loadProducts } from '../scripts/lib/product-registry.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const products = [
  { id: 'n-single', channel: 'note', catalog: { price: '¥1,480', published: true } },
  { id: 'n-mag', channel: 'note', catalog: { price: '¥5,980（41記事セット・単品合計¥59,200）', published: true } },
  { id: 'n-pack-low', channel: 'note', catalog: { price: '¥2,380（予想40問）', published: true } },
  { id: 'n-pack', channel: 'note', catalog: { price: '¥12,800', published: true } },
  { id: 'n-old-pack', channel: 'note', catalog: { price: '¥3,980（旧パック）', published: false } },
  { id: 'n-member', channel: 'note', catalog: { price: '月額 ¥1,480〜（2プラン）', published: false } },
  { id: 'kindle-a', channel: 'kindle', catalog: { id: 'a', priceJpy: 1650, status: 'live' } },
  { id: 'kindle-b', channel: 'kindle', catalog: { id: 'b', priceJpy: 980, status: 'ready' } },
  { id: 'kindle-c', channel: 'kindle', catalog: { id: 'c', priceJpy: 1250, status: 'unpublished' } },
  { id: 'coconala-shindan', channel: 'coconala', catalog: { priceYen: 2000, status: 'listed' } },
  { id: 'coconala-tensaku', channel: 'coconala', catalog: { priceYen: 3000, status: 'listed' } },
  { id: 'coconala-cem', channel: 'coconala', catalog: { priceYen: 5000, status: 'draft' } },
  { id: 'coconala-monthly-old', channel: 'coconala', catalog: { priceYen: 6000, status: 'paused' } },
];
const articlePrices = { 'content/note/a/article.md': 480, 'content/note/b/article.md': 2980, 'content/note/free/article.md': 0 };
const strategy = (note, kindle, coconala) => ({
  channels: [
    { id: 'note', fourP: { price: note }, fourC: { cost: note } },
    { id: 'kindle', fourP: { price: kindle }, fourC: { cost: kindle } },
    { id: 'coconala', fourP: { price: coconala }, fourC: { cost: coconala } },
  ],
});
const NOW = ['単品 ¥480〜2,980（技術士は ¥1,480 にそろえた・2026-11-30）・マガジン ¥1,480〜5,980・パック ¥2,380〜12,800。手取りは約 84%', '1 冊 ¥1,650 以下。択一の一部は ¥980', '診断 ¥2,000、単発の添削 ¥3,000〜5,000'];

test('yenTokens: ¥ の付いた金額と、範囲の上端を拾う（日付・割合は拾わない）', () => {
  assert.deepEqual(yenTokens('単品 ¥480〜2,980（2026-11-30）・約 84%・月 ¥3,000'), [480, 2980, 3000]);
  assert.deepEqual(yenTokens('金額なし'), []);
  assert.deepEqual(yenTokens(undefined), []);
});

test('actualPrices: 公開中の note・記事の単品価格（0 を除く）・売っている Kindle とココナラだけを集める', () => {
  const a = actualPrices(products, articlePrices);
  assert.deepEqual([...a.note].sort((x, y) => x - y), [480, 1480, 2380, 2980, 5980, 12800]);
  assert.deepEqual([...a.kindle].sort((x, y) => x - y), [980, 1650]);
  assert.deepEqual([...a.coconala].sort((x, y) => x - y), [2000, 3000, 5000]);
});

test('今の文言は一致し、照合した金額の数を返す', () => {
  const r = channelPriceMismatches(strategy(...NOW), { products, articlePrices });
  assert.deepEqual(r.mismatches, []);
  assert.equal(r.channels, 3);
  assert.equal(r.checked, (7 + 2 + 3) * 2);
  assert.deepEqual(r.noPrices, []);
});

test('回帰: 旧文言「月 ¥6,000」「パック ¥3,980〜11,800」は不一致になる', () => {
  const r = channelPriceMismatches(strategy('単品 ¥480〜2,980・パック ¥3,980〜11,800', NOW[1], '診断 ¥2,000、月額の添削 月 ¥6,000'), { products, articlePrices });
  assert.deepEqual(r.mismatches, [
    { channel: 'note', field: 'fourP.price', yen: 3980 },
    { channel: 'note', field: 'fourP.price', yen: 11800 },
    { channel: 'note', field: 'fourC.cost', yen: 3980 },
    { channel: 'note', field: 'fourC.cost', yen: 11800 },
    { channel: 'coconala', field: 'fourP.price', yen: 6000 },
    { channel: 'coconala', field: 'fourC.cost', yen: 6000 },
  ]);
});

test('検査不成立を見分けられる: 金額が 0 件・実価格を読めないチャネル', () => {
  assert.equal(channelPriceMismatches(strategy('金額なし', '金額なし', '金額なし'), { products, articlePrices }).checked, 0);
  assert.deepEqual(channelPriceMismatches(strategy(...NOW), { products: [], articlePrices: {} }).noPrices, ['note', 'kindle', 'coconala']);
});

test('実データ: チャネル設計の価格の写しは商品の正本と一致する（検査対象 0 件を合格にしない）', () => {
  const { products: real, articlePrices: realPrices, errors } = loadProducts();
  assert.deepEqual(errors, []);
  const r = channelPriceMismatches(readDataset(REPO_ROOT, 'config.channel-strategy'), { products: real, articlePrices: realPrices });
  assert.deepEqual(r.mismatches, []);
  assert.deepEqual(r.noPrices, []);
  assert.ok(r.channels >= 3 && r.checked >= 10, JSON.stringify({ channels: r.channels, checked: r.checked }));
});

test('actualPriceBands: チャネルごとの最小〜最大。note は型で分け、記事の単品価格は「単品」に入る', () => {
  const tiered = products.map((p) => ({ ...p, tier: { 'n-single': 'single', 'n-mag': 'magazine', 'n-pack-low': 'pack', 'n-pack': 'pack', 'n-old-pack': 'pack' }[p.id] }));
  const b = actualPriceBands(tiered, articlePrices);
  assert.deepEqual(b.note, [
    { label: '単品', min: 480, max: 2980, count: 3 },
    { label: 'マガジン', min: 5980, max: 5980, count: 1 },
    { label: 'パック', min: 2380, max: 12800, count: 2 },
  ]);
  assert.deepEqual(b.kindle, [{ label: null, min: 980, max: 1650, count: 2 }]);
  assert.deepEqual(b.coconala, [{ label: null, min: 2000, max: 5000, count: 3 }]);
  // 読めないチャネルは 0 円の帯を作らず空にする
  assert.deepEqual(actualPriceBands([], {}), { note: [], kindle: [], coconala: [] });
});

test('回帰: パックの本体として売る記事は単品の帯に入れない（照合の集合には残す）', () => {
  const body = 'content/note/x/magazines/まるごとパック/article.md';
  const inPack = 'content/note/x/magazines/まるごとパック/01/article.md';
  const list = [
    { id: 'pack', channel: 'note', tier: 'pack', catalog: { price: '¥11,800（二次まるごと）', published: true }, members: [body, inPack] },
    { id: 'mag', channel: 'note', tier: 'magazine', catalog: { price: '¥1,480', published: true }, members: [] },
  ];
  // 高いだけの単品（どの商品の本体でもない）は単品のまま。価格の大きさでは切らない
  const prices = { [body]: 11800, [inPack]: 980, 'content/note/x/高い単品/article.md': 11800 };
  assert.deepEqual([...bundleBodyArticles(list, prices)], [body]);
  const b = actualPriceBands(list, prices);
  assert.deepEqual(b.note.find((x) => x.label === '単品'), { label: '単品', min: 980, max: 11800, count: 2 });
  assert.deepEqual(actualPriceBands(list, { [body]: 11800, [inPack]: 980 }).note.find((x) => x.label === '単品'), { label: '単品', min: 980, max: 980, count: 1 });
  assert.ok(actualPrices(list, { [body]: 11800 }).note.has(11800));
});

test('実データ: 単品の帯はセットの本体の記事を含まない', () => {
  const { products: real, articlePrices: realPrices } = loadProducts();
  const bodies = bundleBodyArticles(real, realPrices);
  const single = actualPriceBands(real, realPrices).note.find((x) => x.label === '単品');
  assert.ok(single && single.count > 0, '単品を 1 件も読めない');
  const packMax = Math.max(...[...bodies].map((path) => realPrices[path]), 0);
  if (bodies.size) assert.ok(single.max < packMax, `単品の上端 ${single.max} がセットの本体 ${packMax} 以上`);
});
