import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { excludedReports, latestReport, listReports, writeReport } from '../scripts/lib/metric-reports.mjs';
import { gscContractIssues } from '../scripts/lib/report-contract.mjs';
import { restore } from '../scripts/ops/ci-data.mjs';
import { saveResult } from '../scripts/fetch-gsc-data/fetch-gsc-data.mjs';
import { planRestore } from '../scripts/maint/restore-gsc-reports.mjs';

const row = (k, n = 1) => ({ keys: [k], clicks: n, impressions: 10, ctr: n / 10, position: 5 });
const meta = (over = {}) => ({ startDate: '2026-11-17', endDate: '2026-12-14', type: 'web', dataState: 'final', filters: [], truncated: false, ...over });
const full = { meta: meta(), rows: [row('/a'), row('/b'), row('/c')] };
const filtered = { meta: meta({ filters: [{ dimension: 'page', operator: 'contains', expression: '/standards/' }] }), rows: [row('/standards/x')] };
const limited = { meta: meta({ truncated: true, limit: 1 }), rows: [row('/a')] };
const AM = { stamp: '2026-12-18T00-03-03' };
const PM = { stamp: '2026-12-18T07-38-42' };
const temp = (t) => {
  const root = mkdtempSync(join(tmpdir(), 'report-contract-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
};
const put = (root, file, value) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), JSON.stringify(value)); };
const FILE = 'data/gsc/reports/2026-12-18.json';
const day = (reports) => ({ schemaVersion: 1, source: 'gsc', date: '2026-12-18', reports });

test('全体の取得のあとの絞り込み・上限つきの取得は同じ日の枠を置き換えない（逆順でも枠に入らない）', (t) => {
  for (const bad of [filtered, limited]) {
    const root = temp(t);
    writeReport(root, 'gsc.page', full, AM);
    assert.throws(() => writeReport(root, 'gsc.page', bad, PM), /正本の取得条件/);
    assert.equal(latestReport(root, 'gsc.page').data.rows.length, 3);
    const reversed = temp(t);
    assert.throws(() => writeReport(reversed, 'gsc.page', bad, AM), /正本の取得条件/);
    writeReport(reversed, 'gsc.page', full, PM);
    assert.equal(latestReport(reversed, 'gsc.page').data.rows.length, 3);
  }
});

test('truncated=false でも、要求の絞り込み・日数の違いを見つける', () => {
  assert.equal(gscContractIssues('gsc.page', full).length, 0);
  assert.match(gscContractIssues('gsc.page', { meta: meta({ filters: undefined, requests: [{ dimensionFilterGroups: [{ filters: [{ dimension: 'country', operator: 'equals', expression: 'jpn' }] }] }] }), rows: [] })[0], /country equals jpn/);
  assert.match(gscContractIssues('gsc.page', { meta: meta({ startDate: '2026-12-08' }), rows: [] })[0], /7 日/);
  assert.equal(gscContractIssues('gsc.date', { meta: meta({ startDate: '2026-12-08' }), rows: [] }).length, 0);
});

test('空の応答と古い取得は既存の行を消さず、同じ条件の取り直しと別の日・別の枠は書ける', (t) => {
  const root = temp(t);
  writeReport(root, 'gsc.page', full, AM);
  assert.throws(() => writeReport(root, 'gsc.page', { meta: meta(), rows: [] }, PM), /0 行/);
  writeReport(root, 'gsc.page', { ...full, rows: full.rows.slice(1) }, PM);
  assert.equal(latestReport(root, 'gsc.page').data.rows.length, 2);
  assert.throws(() => writeReport(root, 'gsc.page', full, AM), /新しい記録/);
  writeReport(root, 'gsc.query', full, PM);
  writeReport(root, 'gsc.page', full, { stamp: '2026-12-19T00-00-00' });
  assert.equal(listReports(root, 'gsc.page').length, 2);
  assert.equal(listReports(root, 'gsc.query').length, 1);
});

test('過去の上書きの跡は読み手に渡らず、1 つ前の正本と除いた理由が分かる', (t) => {
  const root = temp(t);
  writeReport(root, 'gsc.page', full, { stamp: '2026-12-11T00-00-00' });
  put(root, FILE, day({ page: { stamp: PM.stamp, ...limited } }));
  assert.equal(latestReport(root, 'gsc.page').file, 'data/gsc/reports/2026-12-11.json');
  assert.equal(listReports(root, 'gsc.page', { includeScoped: true }).length, 2);
  assert.deepEqual(excludedReports(root, 'gsc.page').map((r) => r.ref), [`${FILE}#page`]);
});

test('GA4 は同じ条件なら取り直せ、件数の上限や日数が違う取得では置き換えない（月次の枠は併存）', (t) => {
  const root = temp(t);
  const ga4 = (over) => ({ meta: { startDate: '2026-11-20', endDate: '2026-12-17', limit: 10000, japanOnly: true, ...over }, rows: [{ page: '/a', sessions: 1 }] });
  writeReport(root, 'ga4.page', ga4(), AM);
  writeReport(root, 'ga4.page', ga4({ rowCount: 9 }), PM);
  assert.throws(() => writeReport(root, 'ga4.page', ga4({ limit: 100 }), PM), /limit/);
  assert.throws(() => writeReport(root, 'ga4.page', ga4({ startDate: '2026-12-11' }), PM), /windowDays/);
  writeReport(root, 'ga4.affiliate-by-page', ga4(), AM);
  writeReport(root, 'ga4.affiliate-by-page', ga4({ startDate: '2026-11-03' }), { ...PM, allow: ['windowDays'] });
  writeReport(root, 'ga4.cta-clicks-by-label', ga4({ windowKind: 'days' }), AM);
  writeReport(root, 'ga4.cta-clicks-by-label', ga4({ windowKind: 'month', startDate: '2026-11-01', endDate: '2026-11-30' }), PM);
  assert.equal(listReports(root, 'ga4.cta-clicks-by-label').length, 2);
});

test('CLI は条件の違う取得を枠に書かず、--out のファイルには書く', (t) => {
  const root = temp(t);
  const opts = { effectiveDimensions: ['page'] };
  writeReport(root, 'gsc.page', full, AM);
  assert.equal(saveResult(root, limited, opts).ref, null);
  assert.equal(latestReport(root, 'gsc.page').data.rows.length, 3);
  const out = join(root, '.tmp/adhoc.json');
  assert.equal(saveResult(root, filtered, { ...opts, out }).ref, out);
  assert.equal(JSON.parse(readFileSync(out, 'utf8')).rows.length, 1);
});

test('CI の書き戻しは枠ごとに合わせ、job の間に入った別の枠と新しい正本を消さない', (t) => {
  const root = temp(t);
  const dir = join(root, 'saved');
  const file = join('files', FILE);
  const run = (base, incoming) => {
    put(root, FILE, day(base));
    put(dir, file, day(incoming));
    put(dir, 'manifest-1.json', { files: [FILE], deleted: [] });
    restore(root, dir);
    restore(root, dir); // 2 回当てても同じ
    return JSON.parse(readFileSync(join(root, FILE), 'utf8')).reports;
  };
  const page = (data, at) => ({ stamp: at.stamp, ...data });
  assert.deepEqual(Object.keys(run({ page: page(full, PM) }, { query: page(full, AM) })), ['page', 'query']);
  assert.equal(run({ page: page(full, AM) }, { page: page(limited, PM) }).page.rows.length, 3);
  assert.equal(run({ page: page(full, PM) }, { page: page({ ...full, rows: [row('/old')] }, AM) }).page.rows.length, 3);
  assert.equal(run({ page: page(limited, PM) }, { page: page(full, AM) }).page.rows.length, 3);
});

test('復元は履歴の新しい順に同じ期間の正本を選び、正本しか無ければ何もしない', () => {
  const now = day({ page: { stamp: PM.stamp, ...limited }, query: { stamp: AM.stamp, ...full } });
  const versions = [{ sha: 'c', day: now }, { sha: 'b', day: day({ page: { stamp: AM.stamp, ...full } }) }, { sha: 'a', day: null }];
  const plan = planRestore(now, versions);
  assert.deepEqual(plan.map((p) => [p.section, p.sha, p.report.stamp]), [['page', 'b', AM.stamp]]);
  assert.equal(planRestore(now, [])[0].sha, null);
  assert.equal(planRestore(day({ page: { stamp: AM.stamp, ...full } }), versions).length, 0);
});
