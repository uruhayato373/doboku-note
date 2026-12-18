import test from 'node:test';
import assert from 'node:assert/strict';
import { getCatalog } from '../scripts/lib/standards-structure.mjs';
import { extractStandardEdition, groupAgencyDocuments, standardChapterMetaTitle, standardKindLabel, standardsAgencyAbbreviation, standardsAgencyCommonTitle } from '../src/lib/standards-labels.mjs';

// 基準書一覧の機関カードは、正式名ではなく種類名だけを縦に並べる。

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

// 機関ページ・章ページの題名（検索語に合わせた生成。DN-1382）。

test('機関ページの題名: 共通仕様書の実名・年度の版・必携のある機関だけ「工事必携」', () => {
  const { documents } = getCatalog();
  const of = (id) => documents.filter((d) => d.agencyId === id);
  const title = (id) => { const docs = of(id); const c = docs.find((d) => d.role === 'common'); return standardsAgencyCommonTitle(c.agencyName, c.title, docs); };
  assert.equal(title('hokkaido'), '北海道開発局 道路・河川工事仕様書（令和8年度版）');
  assert.equal(title('tohoku'), '東北地方整備局 土木工事共通仕様書（令和8年度版）');
  assert.equal(title('kyushu'), '九州地方整備局 土木工事共通仕様書（令和8年3月）・工事必携');
  assert.equal(extractStandardEdition('令和8年度版 道路・河川工事仕様書 1 工事仕様書（令和8年5月版）'), '令和8年度版');
  assert.equal(extractStandardEdition('土木工事共通仕様書（案）令和8年4月改定'), '令和8年4月改定');
  assert.equal(extractStandardEdition('版の無い文書'), null);
  for (const id of new Set(documents.map((d) => d.agencyId))) {
    const docs = of(id); const c = docs.find((d) => d.role === 'common'); if (!c) continue;
    assert.equal(/工事必携/.test(title(id)), docs.some((d) => /必携/.test(d.title)), `${id}: 必携の有無と題名が食い違う`);
  }
});

test('整備局の略称は地整、開発局など略称の無い機関は null', () => {
  assert.equal(standardsAgencyAbbreviation('東北地方整備局'), '東北地整');
  assert.equal(standardsAgencyAbbreviation('北海道開発局'), null);
});

test('章ページの題名: 章名が編名と同じときだけ重複を 1 回にする', () => {
  assert.equal(standardChapterMetaTitle({ title: '請負契約書 請負契約書', bookTitle: '請負契約書', chapterTitle: '請負契約書' }), '請負契約書');
  assert.equal(standardChapterMetaTitle({ title: '土木工事安全施工技術指針 5． 土木工事安全施工技術指針', bookTitle: '土木工事安全施工技術指針', chapterTitle: '土木工事安全施工技術指針' }), '土木工事安全施工技術指針');
  const keep = { title: '道路工事完成図等作成要領 Ⅰ． 共通編', bookTitle: '道路工事完成図等作成要領', chapterTitle: '共通編' };
  assert.equal(standardChapterMetaTitle(keep), keep.title);
});
