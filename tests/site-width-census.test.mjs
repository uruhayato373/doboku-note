import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizePath, mergePaths, classifyArea, blend, contrastRatio, isLargeText, contrastThreshold,
  flattenLayers, evaluateContrast, parseRowsText, latestRows, summarize, compareRows, isCandidateHtml,
  isRedirectHtml, runExitCode, loadSitemapPaths, PROBE_404,
} from '../scripts/reports/site-width-census.mjs';

test('normalizePath: index.html・.html・末尾スラッシュ・query を落とす', () => {
  assert.equal(normalizePath('/exam/a/index.html'), '/exam/a');
  assert.equal(normalizePath('/exam/a.html'), '/exam/a');
  assert.equal(normalizePath('/exam/a/'), '/exam/a');
  assert.equal(normalizePath('/exam/a?x=1#h'), '/exam/a');
  assert.equal(normalizePath('/index.html'), '/');
  assert.equal(normalizePath('/'), '/');
});

test('mergePaths: 正規化で重複排除し件数を数える', () => {
  const r = mergePaths({ sitemap: ['/a/', '/b'], outOnly: ['/a.html', '/c/index.html'], always: ['/b', '/search'] });
  assert.deepEqual(r.paths.map(p => p.path), ['/a', '/b', '/c', '/search']);
  assert.equal(r.paths.find(p => p.path === '/a').fetchPath, '/a/');
  assert.equal(r.counts.fromSitemap, 2);
  assert.equal(r.counts.outOnly, 1);
  assert.equal(r.counts.duplicatesRemoved, 2);
});

test('classifyArea: 8 領域', () => {
  const cases = { '/': '共通', '/search': '共通', '/404': '共通', '/about': '共通', '/exam': '資格一覧', '/exam/x': '資格一覧', '/exam/x/y': '試験記事', '/laws/a': '法令', '/practice/a': '実務', '/standards/a/b': '公的基準', '/tools/a': 'ツール', '/topics/a': 'テーマ', [PROBE_404]: '共通' };
  for (const [p, a] of Object.entries(cases)) assert.equal(classifyArea(p), a, p);
});

test('html 候補の判定', () => {
  assert.equal(isCandidateHtml('exam/a.html'), true);
  assert.equal(isCandidateHtml('_next/x.html'), false);
  assert.equal(isCandidateHtml('_not-found.html'), false);
  assert.equal(isCandidateHtml('index.txt'), false);
  assert.equal(isRedirectHtml('<meta http-equiv="refresh" content="0;url=/a">'), true);
  assert.equal(isRedirectHtml('<html></html>'), false);
});

test('コントラスト比と大きい文字の閾値', () => {
  assert.ok(Math.abs(contrastRatio([0, 0, 0], [255, 255, 255]) - 21) < 1e-9);
  assert.equal(contrastRatio([10, 20, 30], [10, 20, 30]), 1);
  assert.equal(isLargeText(24, 400), true);
  assert.equal(isLargeText(18.66, 700), true);
  assert.equal(isLargeText(18.66, 400), false);
  assert.equal(isLargeText(16, 700), false);
  assert.equal(contrastThreshold(16, 400), 4.5);
  assert.equal(contrastThreshold(24, 400), 3);
});

test('alpha 合成と層の平坦化', () => {
  assert.deepEqual(blend([0, 0, 0, 0.5], [255, 255, 255, 1]).map(Math.round), [128, 128, 128, 1]);
  assert.equal(flattenLayers([[1, 2, 3, 0.5]]), null);
  assert.deepEqual(flattenLayers([[0, 0, 0, 0.5], [255, 255, 255, 1]]).map(Math.round), [128, 128, 128, 1]);
});

test('evaluateContrast: 不合格・合格・未解決を分ける', () => {
  const base = { path: 'p', text: 't', size: 16, weight: 400, count: 2 };
  const r = evaluateContrast([
    { ...base, fg: [119, 119, 119, 1], layers: [[255, 255, 255, 1]] }, // 4.48 → 不合格
    { ...base, fg: [0, 0, 0, 1], layers: [[255, 255, 255, 1]] },
    { ...base, fg: [0, 0, 0, 1], layers: [], unresolved: true },
    { ...base, size: 24, fg: [119, 119, 119, 1], layers: [[255, 255, 255, 1]] }, // 大きい文字は 3.0
  ]);
  assert.equal(r.failures.length, 1);
  assert.equal(r.failures[0].count, 2);
  assert.equal(r.unresolved, 2);
  assert.equal(r.checked, 6);
  assert.equal(r.pass, 4);
});

test('parseRowsText: 末尾の未完行だけ切り戻す', () => {
  const ok = parseRowsText('{"a":1}\n{"a":2}\n{"a"');
  assert.equal(ok.rows.length, 2);
  assert.equal(ok.truncated, true);
  assert.equal(ok.valid, '{"a":1}\n{"a":2}\n');
  assert.throws(() => parseRowsText('{bad\n{"a":1}\n'));
  assert.equal(parseRowsText('').rows.length, 0);
});

const mkRow = (path, theme, widths, extra = {}) => ({ path, theme, area: classifyArea(path), plannedWidths: Object.keys(widths).map(Number), widths, ...extra });
const m = (o = {}) => ({ pageOverflow: 0, bands: { total: 1, over: 0, examples: [] }, thumbs: 1, omitted: 0, tables: { total: 0, over: 0, examples: [] }, katex: { total: 0, over: 0, examples: [] }, ...o });

test('latestRows は後勝ち、summarize は失敗行を成功に数えない', () => {
  const rows = [
    { path: '/a', theme: 'light', error: 'x', plannedWidths: [375] },
    mkRow('/a', 'light', { 375: m({ pageOverflow: 5 }) }),
    { path: '/b', theme: 'light', error: 'HTTP 500', plannedWidths: [375, 993] },
  ];
  assert.equal(latestRows(rows).length, 2);
  const s = summarize(rows);
  assert.equal(s.conditions.total, 3);
  assert.equal(s.conditions.successful, 1);
  assert.equal(s.conditions.failedCount, 2);
  assert.equal(s.pageOverflow.conditions, 1);
});

test('compareRows: 共通 URL の増減・片側のみ・新規コントラスト', () => {
  const fail = { path: 'x', text: 't', fg: '#777777', bg: '#ffffff', ratio: 4, size: 16, weight: 400, count: 1 };
  const before = [mkRow('/a', 'light', { 577: m({ tables: { total: 1, over: 2, examples: [] } }), 993: m() }), mkRow('/only-b', 'light', { 577: m(), 993: m() })];
  const after = [mkRow('/a', 'light', { 577: m({ tables: { total: 1, over: 1, examples: [] } }), 993: m({ contrast: { checked: 1, unresolved: 0, failures: [fail] } }) }), mkRow('/only-a', 'light', { 577: m(), 993: m() })];
  const c = compareRows(before, after);
  assert.equal(c.perUrl.length, 1);
  assert.equal(c.perUrl[0].w577.delta, -1);
  assert.deepEqual(c.onlyBefore, ['/only-b']);
  assert.deepEqual(c.onlyAfter, ['/only-a']);
  assert.equal(c.newContrast.length, 1);
});

test('runExitCode: 0 件は緑にしない', () => {
  assert.equal(runExitCode({ target: 0, measured: 0, failed: 0 }), 1);
  assert.equal(runExitCode({ target: 10, measured: 0, failed: 0 }), 1);
  assert.equal(runExitCode({ target: 10, measured: 5, failed: 5 }), 1);
  assert.equal(runExitCode({ target: 10, measured: 10, failed: 0 }), 0);
  assert.equal(runExitCode({ target: 0, measured: 0, failed: 0, connectionError: true }), 2);
});

test('loadSitemapPaths: index を辿り base 上のパスにする', async () => {
  const files = {
    'http://h/sitemap.xml': '<sitemapindex><sitemap><loc>https://prod.example/s1.xml</loc></sitemap></sitemapindex>',
    'http://h/s1.xml': '<urlset><url><loc>https://prod.example/exam/a</loc></url><url><loc>https://prod.example/</loc></url></urlset>',
  };
  const paths = await loadSitemapPaths('http://h', async u => files[u]);
  assert.deepEqual(paths, ['/exam/a', '/']);
});
