import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { countDebt, compare } from '../scripts/checks/check-admin-ui-debt.mjs';

test('className の単語 "card" だけを数え、card-grid などの別クラスは数えない', () => {
  const src = [
    '<div className="card">',
    '<div className="card warn-border">',
    "<div className='muted card'>",
    '<div className={`card ${x}`}>',
    '<div className="card-grid">',
    '<Card className="gap-0">',
  ].join('\n');
  assert.equal(countDebt(src).rawCard, 4);
});

test('style={{ の出現を数える', () => {
  assert.equal(countDebt('<a style={{ margin: 0 }} /><b style={{a:1}} /><c style={s} />').inlineStyle, 2);
});

test('手で組んだ絞り込みを数え、部品と文字のバッジは数えない', () => {
  const hand = ['<nav className="filterbar mb-3!">', '<Link className={\'chip\' + (a ? \' active\' : \'\')} href="/a">', '<Link href="/b" className="chip">'].join('\n');
  assert.equal(countDebt(hand).handChip, 3);
  assert.equal(countDebt('<FilterBar><FilterChip href="/a" active>a</FilterChip></FilterBar><span className="chip">v1</span>').handChip, 0);
});

test('基準値より増えたページと、基準値に無い新規ページの 1 件以上を回帰にする', () => {
  const baseline = { 'a.tsx': { rawCard: 2, inlineStyle: 3 } };
  const current = { 'a.tsx': { rawCard: 3, inlineStyle: 1 }, 'new.tsx': { rawCard: 0, inlineStyle: 1 } };
  const { regressions, improvements } = compare(current, baseline);
  assert.deepEqual(regressions.map((r) => [r.file, r.key, r.isNew]), [['a.tsx', 'rawCard', false], ['new.tsx', 'inlineStyle', true]]);
  assert.deepEqual(improvements.map((i) => [i.file, i.key]), [['a.tsx', 'inlineStyle']]);
});

test('基準値どおりなら回帰なし', () => {
  const b = { 'a.tsx': { rawCard: 1, inlineStyle: 1 } };
  assert.deepEqual(compare(JSON.parse(JSON.stringify(b)), b), { regressions: [], improvements: [] });
});

test('生の <table> と、状態表示の生の badge クラス（組み立て式も含む）を数える', () => {
  const src = [
    '<table className="data">',
    '<Table>',
    '<span className="badge good">済</span>',
    "<span className={'badge ' + tone}>x</span>",
    '<Badge variant="outline">x</Badge>',
    '<span className="badge-col">x</span>',
  ].join(String.fromCharCode(10));
  const c = countDebt(src);
  assert.equal(c.rawTable, 1);
  assert.equal(c.rawBadge, 2);
});

test('基準値に無い項目（あとから足した rawTable 等）は 0 とみなして回帰にする', () => {
  const { regressions } = compare({ 'a.tsx': { rawCard: 0, inlineStyle: 0, rawTable: 1 } }, { 'a.tsx': { rawCard: 0, inlineStyle: 0 } });
  assert.deepEqual(regressions.map((r) => [r.key, r.base, r.now]), [['rawTable', 0, 1]]);
});

test('shadcn の Card・Badge の直接利用と、手で組んだ表（TableFrame・shadcn の Table）を数える（DN-0851）', () => {
  const src = [
    '<Card className="gap-1">',
    '<Card>',
    '<CardContent>',
    '<PanelCard title="x">',
    '<Badge variant="outline">x</Badge>',
    '<StatusBadge tone="good">x</StatusBadge>',
    '<TableFrame>',
    '<Table>',
    '<TableRow>',
    '<DataTable columns={c} rows={r} />',
  ].join('\n');
  const c = countDebt(src);
  assert.equal(c.uiCard, 2);
  assert.equal(c.uiBadge, 1);
  assert.equal(c.handTable, 2);
});


// 手で組んだ表を残してよい画面と、共通の DataTable・KeyValueTable で表せない理由。足すときは理由を書き、移したら消す。
const HAND_TABLE_ALLOWED = new Map([
  ['tools/admin-app/src/app/content/lineup/page.tsx', '資格×チャネルの行列（資格の見出しを rowSpan で段へ結合する）'],
  ['tools/admin-app/src/app/content/series/page.tsx', '章の見出し行（colSpan の rowgroup）で区切った目次順の一覧'],
  ['tools/admin-app/src/app/metrics/kpi/page.tsx', 'KPI ツリー（群ごとの tbody と見出し行・階層の字下げ・資格が列）'],
  ['tools/admin-app/src/app/plan/roadmap/page.tsx', '月ごとの工程表（行が #month-YYYY-MM の飛び先・今月の行を塗る・列幅固定）'],
  ['tools/admin-app/src/app/schedule/page.tsx', '月のカレンダー（7 曜日の格子）'],
  ['tools/admin-app/src/components/channel-annual-board.tsx', '時期順の年間の設計図（1 セルに枠の束・列幅固定・並べ替えない）'],
]);

test('手で組んだ表が残る画面は、理由つきの許可リストと一致する', () => {
  const { files } = JSON.parse(readFileSync(join(REPO_ROOT, '.claude/config/admin-ui-debt-baseline.json'), 'utf8'));
  const hand = Object.entries(files).filter(([, c]) => c.handTable > 0).map(([f]) => f).sort();
  assert.deepEqual(hand, [...HAND_TABLE_ALLOWED.keys()].sort());
});

test('カードの中の表・StatCard の直接利用・右に常設した欄を数え、カードの外の表は数えない', () => {
  const src = '<PanelCard title="a"><p>x</p></PanelCard><DataTable /><PanelCard title="b"><Stack><DataTable columns={c} /></Stack></PanelCard><StatCard label="x" /><StatRow items={i} /><aside className="w-40">x</aside>';
  const c = countDebt(src);
  assert.deepEqual([c.tableInCard, c.looseStat, c.sideRail], [1, 1, 1]);
});
