// ページ別の GA4 集計を URL で数える（DN-1473）。pagePath は 2026-12-17 まで入口のページのまま記録されていた。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pageFilter, runPageReport } from '../scripts/lib/ga4-client.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const client = (rows, dims, metrics) => ({
  async runReport(req) {
    this.req = req;
    return [{
      rows: rows.map(([d, m]) => ({ dimensionValues: d.map((value) => ({ value })), metricValues: m.map((v) => ({ value: String(v) })) })),
      rowCount: rows.length,
      dimensionHeaders: dims.map((name) => ({ name })),
      metricHeaders: metrics.map((name) => ({ name })),
    }];
  },
});
const plain = (r) => r.rows.map((x) => [...x.dimensionValues.map((d) => d.value), ...x.metricValues.map((m) => Number(m.value))]);

test('クエリ違いを 1 ページに寄せ、本番以外のホストを落とし、列の名前と並びは pagePath のまま返す', async () => {
  const c = client([
    [['https://doboku-note.com/a?utm_source=x', 'click', 'week'], [2]],
    [['https://doboku-note.com/a#h', 'click', 'week'], [3]],
    [['https://doboku-note.com/a', 'click', 'base'], [7]],
    [['https://doboku-note.com/b', 'click', 'week'], [6]],
    [['http://localhost:3025/a', 'click', 'week'], [100]],
    [['(not set)', 'click', 'week'], [100]],
  ], ['pageLocation', 'eventName', 'dateRange'], ['eventCount']);
  const r = await runPageReport(c, {
    dimensions: [{ name: 'pagePath' }, { name: 'eventName' }], metrics: [{ name: 'eventCount' }],
    orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
  });
  assert.deepEqual(c.req.dimensions.map((d) => d.name), ['pageLocation', 'eventName']);
  assert.deepEqual(r.dimensionHeaders, ['pagePath', 'eventName', 'dateRange']);
  assert.deepEqual(plain(r), [['/a', 'click', 'base', 7], ['/b', 'click', 'week', 6], ['/a', 'click', 'week', 5]]);
  assert.equal(r.rowCount, 3);
});

test('率はセッション数で重みを付けて平均し、sessions が無ければ止まる', async () => {
  const metrics = [{ name: 'sessions' }, { name: 'engagementRate' }];
  const c = client([
    [['https://doboku-note.com/a?q=1'], [1, 1]],
    [['https://doboku-note.com/a'], [3, 0.2]],
    [['https://doboku-note.com/z'], [0, 0]],
  ], ['pageLocation'], ['sessions', 'engagementRate']);
  const r = plain(await runPageReport(c, { dimensions: [{ name: 'pagePath' }], metrics }));
  assert.deepEqual(r[0].slice(0, 2), ['/a', 4]);
  assert.ok(Math.abs(r[0][2] - 0.4) < 1e-9);
  assert.deepEqual(r[1], ['/z', 0, 0]);
  await assert.rejects(runPageReport(c, { dimensions: [{ name: 'pagePath' }], metrics: [metrics[1]] }), /sessions/);
  await assert.rejects(runPageReport(c, { dimensions: [{ name: 'date' }], metrics }), /pagePath/);
});

test('pageFilter はそのページだけ、または配下だけに当たる', () => {
  const f = pageFilter('/tools/kakomon-quiz').filter;
  const re = new RegExp(`^(?:${f.stringFilter.value})$`);
  assert.equal(f.fieldName, 'pageLocation');
  for (const ok of ['', '/', '?q=1', '#a']) assert.match(`https://doboku-note.com/tools/kakomon-quiz${ok}`, re);
  for (const ng of ['https://doboku-note.com/tools/kakomon-quiz/pe-first-stage', 'http://localhost:3025/tools/kakomon-quiz']) assert.doesNotMatch(ng, re);
  assert.deepEqual(pageFilter('/exam/rccm/', { prefix: true }).filter.stringFilter, { matchType: 'BEGINS_WITH', value: 'https://doboku-note.com/exam/rccm/' });
});

test('GA4 の条件に pagePath を使わず、pagePath の次元を持つ取得は runPageReport を通す', () => {
  const files = readdirSync(join(REPO_ROOT, 'scripts'), { recursive: true }).filter((f) => f.endsWith('.mjs'));
  assert.ok(files.length > 100, `検査対象が少なすぎる: ${files.length}`);
  const bad = [];
  let dimensionUsers = 0;
  for (const f of files) {
    const src = readFileSync(join(REPO_ROOT, 'scripts', f), 'utf8');
    if (/fieldName:\s*["']pagePath["']|field\(\s*["']pagePath["']/.test(src)) bad.push(`${f}: 条件`);
    if (/fetch[\\/]|search[\\/]|reports[\\/]/.test(f) && /name:[^}\n]*["']pagePath["']|:\s*["']pagePath["']/.test(src)) {
      dimensionUsers++;
      if (!src.includes('runPageReport(') && !src.includes('runPageReport :')) bad.push(`${f}: 次元`);
    }
  }
  assert.ok(dimensionUsers >= 4, `次元を使う取得が見つからない: ${dimensionUsers}`);
  assert.deepEqual(bad, []);
});
