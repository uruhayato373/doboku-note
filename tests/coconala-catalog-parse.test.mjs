import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogFromProducts, parseCatalog, readCatalog, readCatalogFromProducts } from '../scripts/lib/coconala-catalog.mjs';

// status と serviceUrl の間に別フィールドがあってもエントリを落とさない（2026-09-30 の取りこぼし）
test('parseCatalog はフィールド順に依存しない', () => {
  const ts = `const SERVICES_RAW = {
  'a': {
    id: 'a',
    status: 'paused',
    pauseReason: 'retired',
    serviceUrl: 'https://coconala.com/services/1',
    priceYen: 3000,
  },
  'b': {
    id: 'b',
    status: 'listed',
    serviceUrl: 'https://coconala.com/services/2',
  },
};`;
  const c = parseCatalog(ts);
  assert.deepEqual(Object.keys(c), ['a', 'b']);
  assert.equal(c.a.status, 'paused');
  assert.equal(c.a.pauseReason, 'retired');
  assert.equal(c.a.serviceUrl, 'https://coconala.com/services/1');
  assert.equal(c.a.priceYen, 3000);
  assert.equal(c.b.status, 'listed');
});

// serviceUrl をエントリの末尾に置いても拾う（2026-11-14: check-coconala-analytics の独自の読み方が
// 技術士の添削 4 件を「カタログに無い」と誤判定した。検算も parseCatalog を使う）
test('parseCatalog はエントリ末尾の serviceUrl を拾う', () => {
  const ts = `const SERVICES_RAW = {
  'c': {
    id: 'c',
    status: 'listed',
    title: 'x',
    priceYen: 3000,
    listedAt: '2026-11-12',
    serviceUrl: 'https://coconala.com/services/3',
  },
};`;
  assert.equal(parseCatalog(ts).c.serviceUrl, 'https://coconala.com/services/3');
});

// 定員（weeklyCapacity）を読む。読まないと coconala-edit が「一度に受注可能な件数」を入れない（2026-11-19）
test('parseCatalog は weeklyCapacity を拾い、無ければ undefined', () => {
  const ts = `const SERVICES_RAW = {
  'd': {
    id: 'd',
    status: 'listed',
    weeklyCapacity: 5,
  },
  'e': {
    id: 'e',
    status: 'listed',
  },
};`;
  const c = parseCatalog(ts);
  assert.equal(c.d.weeklyCapacity, 5);
  assert.equal(c.e.weeklyCapacity, undefined);
});

test('catalogFromProducts: 商品の正本から parseCatalog と同じ形を作り、価格の履歴と資格を載せる', () => {
  const got = catalogFromProducts([
    { id: 'k', channel: 'kindle', order: 0, catalog: {} },
    { id: 'b', channel: 'coconala', qualification: 'rccm', order: 2, catalog: { status: 'draft', title: 'B', priceYen: 3000 } },
    { id: 'a', channel: 'coconala', qualification: 'civil-construction-1', order: 1, catalog: { status: 'paused', pauseReason: 'retired', serviceUrl: 'https://coconala.com/services/1', title: 'A', shortTitle: 'a', priceYen: 12000, priceHistory: [{ priceYen: 10000, until: '2026-09-22' }], archivedAt: '2026-11-12' } },
  ]);
  assert.deepEqual(Object.keys(got), ['a', 'b']);
  assert.equal(got.a.pauseReason, 'retired');
  assert.deepEqual(got.a.priceHistory, [{ priceYen: 10000, until: '2026-09-22' }]);
  assert.equal(got.a.qualification, 'civil-construction-1');
  assert.equal(got.b.serviceUrl, '');
  assert.equal(got.b.pauseReason, null);
  assert.deepEqual(got.b.priceHistory, []);
});

test('readCatalogFromProducts: 実物の正本と生成物（coconala-services.ts）で id・状態・価格・休止の理由が一致する', () => {
  const fromProducts = readCatalogFromProducts();
  const fromTs = readCatalog();
  assert.ok(Object.keys(fromProducts).length > 0, '正本から 1 件も読めない');
  assert.deepEqual(Object.keys(fromProducts).sort(), Object.keys(fromTs).sort());
  for (const [id, p] of Object.entries(fromProducts)) {
    const t = fromTs[id];
    for (const k of ['status', 'serviceUrl', 'priceYen', 'title', 'shortTitle', 'pauseReason']) assert.equal(p[k], t[k], `${id}.${k}`);
  }
});
