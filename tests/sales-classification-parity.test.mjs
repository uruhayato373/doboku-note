// tests/sales-classification-parity.test.mjs
//
// DN-1369: 売上の資格への振り分けと KDP の対象判定が、レポートごとに食い違わないことを固定する。
// channel-economics（チャネル設計・手取り）と qualification-market（展開の判断材料）が同じ売上を同じ資格に分け、
// KDP の bookId 無しの行（他サイトの本）をどの集計も同じに扱う。実データ（data/note・data/kdp）で確かめる。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildChannelView } from '../scripts/lib/channel-economics.mjs';
import { loadMarketInputs } from '../scripts/lib/market-inputs.mjs';
import { salesByQualification } from '../scripts/lib/qualification-market.mjs';
import { loadLineupConfig, classifySale, withSaleProducts } from '../scripts/lib/product-lineup.mjs';
import { salesAttribution } from '../scripts/lib/sales-attribution.mjs';
import { qualificationKey } from '../scripts/lib/sales-by-qualification.mjs';
import { isKdpTargetBook, loadKindleCatalogIfPresent } from '../scripts/lib/kindle-catalog.mjs';
import { kdpCatalogRoyalty } from '../scripts/lib/net-receipts.mjs';
import { readDataset } from '../scripts/lib/dataset-io.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const WIDE = { startDate: '2000-01-01', endDate: '2999-12-31' };
const input = loadMarketInputs(ROOT);
const products = readDataset(ROOT, 'config.products').products;
const config = loadLineupConfig(ROOT);

/** 売上を 1 資格だけに当たるもの（single）と複数資格にまたがるもの（multi）に分ける。分類は channel-economics 側（loadLineupConfig）で行う */
function splitSales(sales) {
  const single = [], multi = [];
  for (const s of sales) {
    const key = qualificationKey(classifySale(config, s.productId));
    if (key === 'multiple') multi.push(s);
    else if (key !== 'unclassified') single.push(s);
  }
  return { single, multi };
}

test('market-inputs の lineupConfig は商品の正本（saleProducts）を持つ', () => {
  assert.ok(input.lineupConfig.saleProducts instanceof Map);
  assert.ok(input.lineupConfig.saleProducts.size > 0);
});

test('saleProducts があれば商品の正本の資格を優先し、無ければ正規表現へ落ちる（market-inputs が戻してはいけない差）', () => {
  const raw = { qualifications: [{ id: 'q1', stages: [{ id: 's' }] }, { id: 'q2', stages: [{ id: 's' }] }], rules: { note: [{ match: '^x-', cells: ['q2:s'] }] } };
  assert.deepEqual(classifySale(raw, 'x-1'), ['q2:s']);
  const withProducts = withSaleProducts(raw, [{ id: 'x-1', channel: 'note', qualification: 'q1', stage: 's', catalog: { published: true } }]);
  assert.deepEqual(classifySale(withProducts, 'x-1'), ['q1:s']);
});

test('月ごとの資格別売上: channel-economics の帰属と qualification-market が単一資格の売上で一致する', () => {
  const { single } = splitSales(input.sales);
  assert.ok(single.length > 0, '検査対象の売上が 0 件');
  const attr = salesAttribution(config, single, WIDE, products);
  const market = salesByQualification({ lineupConfig: input.lineupConfig, sales: single, orders: [] });
  const months = Object.keys(attr.yenByMonth);
  assert.ok(months.length > 0);
  let checked = 0;
  for (const month of months) {
    for (const [q, yen] of Object.entries(attr.yenByMonth[month])) {
      assert.equal(market[q]?.byMonth[month], yen, `${month} ${q}`);
      checked += 1;
    }
  }
  assert.ok(checked > 0);
  for (const [q, yen] of Object.entries(attr.yenByQualification)) assert.equal(market[q]?.total, yen, `全期間 ${q}`);
});

test('複数資格にまたがる売上: market は等分して資格へ配り、合計は channel-economics の multiple と同じ', () => {
  const { multi } = splitSales(input.sales);
  const attr = salesAttribution(config, multi, WIDE, products);
  const market = salesByQualification({ lineupConfig: input.lineupConfig, sales: multi, orders: [] });
  const marketSum = Object.values(market).reduce((a, q) => a + q.total, 0);
  // 配る資格ごとに円未満を丸めるので、資格数ぶんの端数を許す
  assert.ok(Math.abs(marketSum - (attr.yenByQualification.multiple ?? 0)) <= Object.keys(market).length, `${marketSum} vs ${attr.yenByQualification.multiple}`);
});

test('channel-economics の資格別 note は、同じ分類の販売額 × 手数料控除後の割合', () => {
  const view = buildChannelView(ROOT);
  const keep = view.noteKeepActual ?? view.strategy.fees.note.keepRate;
  const firstMonth = input.sales.map((s) => String(s.date).slice(0, 7)).sort()[0];
  const attr = salesAttribution(config, input.sales, { startDate: `${firstMonth}-01`, endDate: view.today }, products);
  let checked = 0;
  for (const [q, yen] of Object.entries(attr.yenByQualification)) {
    assert.equal(view.byQualification[q]?.note, Math.round(yen * keep), q);
    checked += 1;
  }
  assert.ok(checked > 0);
});

test('KDP: bookId 無しの行（他サイトの本）はどの集計にも入らず、channel-economics の unknown.kindle にも入らない', () => {
  const months = readDataset(ROOT, 'kdp.royalties').months ?? {};
  const rows = Object.values(months).flatMap((m) => m.books ?? []);
  const nullRows = rows.filter((b) => !b.bookId);
  assert.ok(rows.length > 0, 'KDP の行が 0 件');
  assert.ok(nullRows.length > 0, 'bookId 無しの行が実データに無い（この検査が空になった）');
  assert.ok(nullRows.every((b) => !isKdpTargetBook(b)));

  const view = buildChannelView(ROOT);
  const catalogIds = new Set(
    products.filter((p) => p.channel === 'kindle').map((p) => String(p.catalog?.id ?? '').toLowerCase()),
  );
  const targetRoyalty = rows.filter(isKdpTargetBook).reduce((a, b) => a + (b.royalty ?? 0), 0);
  const kindleTotal = Object.values(view.byQualification).reduce((a, q) => a + q.kindle, 0);
  assert.equal(kindleTotal, targetRoyalty);
  const orphan = rows.filter((b) => isKdpTargetBook(b) && !catalogIds.has(String(b.bookId).toLowerCase())).reduce((a, b) => a + (b.royalty ?? 0), 0);
  assert.equal(view.byQualification.unknown?.kindle ?? 0, orphan);
  // net-receipts（月次の手取り）も同じ対象
  const viaNetReceipts = Object.values(months).reduce((a, m) => a + (kdpCatalogRoyalty(m)?.royalty ?? 0), 0);
  assert.equal(viaNetReceipts, targetRoyalty);
});

test('isKdpTargetBook: bookId の有無だけで決める', () => {
  assert.equal(isKdpTargetBook({ bookId: 'c-04' }), true);
  assert.equal(isKdpTargetBook({ bookId: null, royalty: 254 }), false);
  assert.equal(isKdpTargetBook({ bookId: '' }), false);
  assert.equal(isKdpTargetBook(null), false);
  assert.ok(loadKindleCatalogIfPresent);
});
