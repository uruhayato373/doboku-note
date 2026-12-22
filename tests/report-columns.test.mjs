// GA4 の週次レポートを詰めて保存し、読むと元の行へ戻る（DN-0749）
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { packReports, unpackReports } from '../scripts/lib/report-columns.mjs';
import { latestReport, readReportRef, writeReport } from '../scripts/lib/metric-reports.mjs';
import { readLatest } from '../scripts/lib/dataset-io.mjs';

const rows = [{ page: '/a', eventCount: 3, note: null }, { page: '/b', eventCount: 0, note: 'x' }];

test('詰めて戻すと元と同じ。列がそろわない枠・行の無い枠は詰めない', () => {
  const day = { schemaVersion: 1, source: 'ga4', date: '2026-12-22', reports: {
    page: { stamp: 's', rows },
    mixed: { rows: [{ a: 1 }, { a: 1, b: undefined ?? null }] },
    empty: { rows: [] },
    noRows: { meta: { x: 1 } },
  } };
  const packed = JSON.parse(JSON.stringify(packReports(day)));
  assert.deepEqual(packed.reports.page.rows, { columns: ['page', 'eventCount', 'note'], dicts: {}, values: [['/a', 3, null], ['/b', 0, 'x']] });
  assert.ok(Array.isArray(packed.reports.mixed.rows));
  assert.deepEqual(unpackReports(packed), day);
});

test('同じ文字列をくり返す列は 1 回だけ書き、戻すと元の値になる', () => {
  const many = [['/a', 1], ['/b', 2], ['/a', 1], ['/b', 0]].map(([page, eventCount]) => ({ page, eventCount }));
  const day = { reports: { page: { rows: many } } };
  const packed = packReports(day);
  assert.deepEqual(packed.reports.page.rows, { columns: ['page', 'eventCount'], dicts: { page: ['/a', '/b'] }, values: [[0, 1], [1, 2], [0, 1], [1, 0]] });
  assert.deepEqual(unpackReports(packed), day);
});

test('詰めていない値はそのまま返す', () => {
  for (const v of [null, [], { reports: { page: { rows } } }, 'x']) assert.equal(unpackReports(v), v);
});

test('writeReport で書いた GA4 は、3 つの読み口のどれでも元の行で読める', () => {
  const root = mkdtempSync(join(tmpdir(), 'report-columns-'));
  try {
    const data = { meta: { windowKind: 'days' }, rows };
    const { file, ref } = writeReport(root, 'ga4.page', data, { stamp: '2026-12-21T21-00-00' });
    writeReport(root, 'ga4.date', { rows: [{ date: '2026-12-20' }, { date: '2026-12-21' }] }, { stamp: '2026-12-21T21-00-00' });
    assert.equal(JSON.parse(readFileSync(join(root, file), 'utf8')).encoding, 'columns');
    assert.deepEqual(latestReport(root, 'ga4.page').data, data);
    assert.deepEqual(readReportRef(root, ref), data);
    assert.deepEqual(readLatest(root, 'ga4.reports').data.reports.page.rows, rows);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
