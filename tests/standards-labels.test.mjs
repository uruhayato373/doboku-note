import test from 'node:test';
import assert from 'node:assert/strict';
import { getCatalog } from '../scripts/lib/standards-structure.mjs';
import { groupAgencyDocuments, standardEditionShort, standardKindLabel } from '../src/lib/standards-labels.mjs';

// 基準書一覧の機関カードは、正式名ではなく種類名（＋短い版）で並べる。

test('種類名: 共通特記仕様書・局版・必携の各要領を取り違えない', () => {
  assert.equal(standardKindLabel('土木工事共通特記仕様書 令和8年4月'), '共通特記仕様書');
  assert.equal(standardKindLabel('中部地方整備局 土木工事特記仕様書 令和8年6月改訂版'), '特記仕様書');
  assert.equal(standardKindLabel('土木工事共通仕様書 中国地方整備局版 令和8年度版'), '共通仕様書（局版）');
  assert.equal(standardKindLabel('関東地方整備局 土木工事共通仕様書 令和8年度版'), '共通仕様書');
  assert.equal(standardKindLabel('土木請負工事必携／RI計器を用いた盛土の締固め管理要領(案)'), '請負工事必携');
  assert.equal(standardKindLabel('土木工事現場必携 工事書類作成マニュアル編 令和6年3月版（令和7年1月訂正反映）'), '工事書類作成マニュアル');
  assert.equal(standardKindLabel('令和8年度版 道路・河川工事仕様書 5 北海道開発局独自'), '工事仕様書（局独自）');
  assert.equal(standardKindLabel('どれにも当たらない文書'), null);
});

test('版: 月・年度・R表記を短くする', () => {
  assert.equal(standardEditionShort('土木工事共通仕様書 令和8年6月改訂版'), 'R8.6');
  assert.equal(standardEditionShort('土木工事共通仕様書 令和8年度版'), 'R8年度');
  assert.equal(standardEditionShort('土木工事電子書類作成マニュアル R8.3'), 'R8.3');
  assert.equal(standardEditionShort('土木工事書類作成マニュアル'), null);
});

test('収録中の全機関で、種類名が機関名を含まず、同じ種類が 1 行にまとまる', () => {
  const { documents } = getCatalog();
  const agencies = [...new Set(documents.map((d) => d.agencyId))];
  assert.ok(agencies.length > 0, '機関が 0 件（検査が成立しない）');
  for (const agencyId of agencies) {
    const docs = documents.filter((d) => d.agencyId === agencyId);
    const groups = groupAgencyDocuments(docs);
    assert.equal(groups.reduce((s, g) => s + g.count, 0), docs.length, `${agencyId}: 件数が合わない`);
    assert.equal(new Set(groups.map((g) => g.label)).size, groups.length, `${agencyId}: 同じ種類名が 2 行`);
    for (const g of groups) {
      assert.ok(!/地方整備局|開発局|総合事務局/.test(g.label), `${agencyId}: 種類名に機関名 ${g.label}`);
      assert.ok(standardKindLabel(g.title), `${agencyId}: 種類名の表に無い文書 ${g.title}`);
    }
  }
  const kyushu = groupAgencyDocuments(documents.filter((d) => d.agencyId === 'kyushu'));
  assert.ok(kyushu.find((g) => g.label === '請負工事必携').count > 1);
});
