/**
 * gsc-fragment-fold.test.mjs — GSC の見出しリンク（#）の行を足さない（DN-1398）。
 * 実データの形: 本体 634 表示に対し `#` の 7 行が各 124〜625 表示・0 クリック。足すと表示が数倍・CTR が数分の一になる。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { foldFragmentRows, stripFragment } from '../scripts/lib/gsc-fragment-fold.mjs';
import { summarizeCluster, topLowCtrPages } from '../scripts/lib/search-opportunities.mjs';
import { buildIndexingPriority } from '../scripts/lib/gsc-indexing-priority.mjs';

const S = 'https://doboku-note.com';
const A = `${S}/standards/a`;
const fragImpr = [124, 200, 625, 300, 150, 410, 180];
const pageRows = [
  { keys: [A], clicks: 12, impressions: 634, ctr: 12 / 634, position: 8.2 },
  ...fragImpr.map((n, i) => ({ keys: [`${A}#h${i}`], clicks: 0, impressions: n, ctr: 0, position: 5 })),
];
const pqRows = [
  { keys: [A, '共通仕様書 a'], clicks: 12, impressions: 634, position: 12.4 },
  ...fragImpr.map((n, i) => ({ keys: [`${A}#h${i}`, '共通仕様書 a'], clicks: 0, impressions: n, position: 5 })),
];

test('stripFragment は # 以降だけを除く', () => {
  assert.equal(stripFragment(`${A}#x`), A);
  assert.equal(stripFragment(A), A);
});

test('page 行: 本体と # の 8 行は表示が最大の 1 行になり、足し算で膨らまない', () => {
  const out = foldFragmentRows(pageRows);
  assert.equal(out.length, 1);
  assert.equal(out[0].keys[0], A);
  assert.equal(out[0].impressions, 634);
  assert.equal(out[0].clicks, 12);
  assert.equal(out[0].position, 8.2);
  assert.ok(Math.abs(out[0].ctr - 12 / 634) < 1e-9);
});

test('page×query 行: クリックは合計・表示は最大・順位は最大表示の行。検索語が違えば別行', () => {
  const rows = [...pqRows, { keys: [`${A}#z`, '別の語'], clicks: 1, impressions: 10, position: 3 }];
  const out = foldFragmentRows(rows, { queryIndex: 1 });
  assert.equal(out.length, 2);
  const main = out.find((r) => r.keys[1] === '共通仕様書 a');
  assert.deepEqual([main.impressions, main.clicks, main.position], [634, 12, 12.4]);
});

test('# の行のほうが表示が多いとき、順位はその行のものを採る', () => {
  const out = foldFragmentRows([
    { keys: [A], clicks: 0, impressions: 10, position: 9 },
    { keys: [`${A}#h`], clicks: 1, impressions: 50, position: 4 },
  ]);
  assert.deepEqual([out[0].impressions, out[0].clicks, out[0].position], [50, 1, 4]);
});

test('summarizeCluster: # の行で検索語の表示・クリックが数倍にならない', () => {
  const cluster = { id: 's', label: 's', queryPattern: '共通仕様書', pagePrefixes: ['/standards/'] };
  const striking = { minPosition: 10.5, maxPosition: 30, minImpressions: 3, maxCandidatesPerCluster: 5 };
  const c = summarizeCluster(cluster, pqRows, striking);
  assert.equal(c.impressions, 634);
  assert.equal(c.clicks, 12);
  assert.equal(c.candidates[0].impressions, 634);
});

test('topLowCtrPages（旧来から # を畳む。最良順位を採る点だけ foldFragmentRows と違う）: 表示が膨らまない', () => {
  const out = topLowCtrPages(pqRows, { maxPosition: 20, minImpressions: 3, maxCtr: 0.5 });
  assert.equal(out[0].impressions, 634);
  assert.equal(out[0].clicks, 12);
});

test('buildIndexingPriority: ページの需要（表示）は # の行を足さない', () => {
  const batch = [{ url: A, index: { verdict: 'NEUTRAL', coverage_state: '検出 - インデックス未登録' } }];
  const { items } = buildIndexingPriority({ batchResults: batch, gscPageRows: pageRows, legacyRoutes: new Map(), now: new Date('2026-09-17T00:00:00Z') });
  assert.equal(items[0].impressions, 634);
  assert.equal(items[0].clicks, 12);
});
