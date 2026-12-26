// DN-1554: 管理画面の KPI の合計・達成率と note の状態の件数。数字はすべて架空。
/* global URL */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { salesByQualification } from '../scripts/lib/sales-by-qualification.mjs';
import { applicableTarget, kdpMonthFacts } from '../scripts/lib/business-direction.mjs';
import { noteToStage } from '../scripts/lib/content-lifecycle.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const tsx = (code) => JSON.parse(execFileSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', code], { cwd: ROOT, encoding: 'utf8' }));

test('当月の途中: 資格別の KDP は、チャネル別と同じく取得の期間が一致するときだけ足す', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'dn1554-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (rel, value) => { mkdirSync(join(root, rel, '..'), { recursive: true }); writeFileSync(join(root, rel), JSON.stringify(value)); };
  const entry = { range: { start: '2026-12-01', end: '2026-12-26' }, books: [{ bookId: 'A-01', royalty: 100 }] };
  put('data/kdp/royalties.json', { months: { '2026-12': entry } });
  put('config/products.json', { products: [{ id: 'kindle-a-01', channel: 'kindle', order: 0, catalog: { id: 'A-01' } }] });
  const config = { qualifications: [{ id: 'q1', label: '資格1' }], rules: { kindle: [{ match: '^A-', cells: ['q1:first'] }] } };
  const sum = (startDate, endDate) => salesByQualification(root, { startDate, endDate }, config).reduce((a, r) => a + r.value, 0);
  const [channel] = kdpMonthFacts({ entry, catalogBooks: [{ id: 'A-01' }], path: 'x' });
  for (const [startDate, endDate, expected] of [['2026-12-01', '2026-12-25', 0], ['2026-12-01', '2026-12-26', 100]]) {
    const channelValue = channel.period.startDate === startDate && channel.period.endDate === endDate ? channel.value : 0;
    assert.equal(sum(startDate, endDate), expected);
    assert.equal(sum(startDate, endDate), channelValue);
  }
  assert.equal(sum('2026-11-01', '2026-12-25'), 100); // 複数月は変えない
});

test('適用日より前の月には目標を当てない', () => {
  const history = [{ kind: 'target', qualification: 'all', metric: 'netReceipts', value: 1000, effectiveDate: '2026-10-01', createdAt: '2026-09-27T00:00:00Z', file: 'a' }];
  for (const month of ['2026-07', '2026-08', '2026-09']) assert.equal(applicableTarget(history, 'all', 'netReceipts', `${month}-01`), undefined);
  assert.equal(applicableTarget(history, 'all', 'netReceipts', '2026-10-01').value, 1000);
});

test('販売終了の note マガジンは「レビュー」でなく「停止」', () => {
  assert.equal(noteToStage({ published: false, hasLiveUrl: true, retiredAt: '2026-10-01' }), 'retired');
  assert.equal(noteToStage({ published: true, retiredAt: '2026-10-01' }), 'retired');
  assert.equal(noteToStage({ published: false, hasLiveUrl: true }), 'review');
  for (const file of ['lineup.ts', 'lifecycle.ts']) {
    assert.match(readFileSync(new URL(`../tools/admin-app/src/lib/${file}`, import.meta.url), 'utf8'), /retiredAt: m\.retiredAt/, file);
  }
});

test('公開承認待ちは承認待ちに数え、同期の判定が無い公開記事は「済」にしない', () => {
  const out = tsx(`
    import { summarizePlan } from './tools/admin-app/src/lib/note-sync.ts';
    import { drift } from './tools/admin-app/src/lib/ledger-status.ts';
    const row = (sync) => ({ channel: 'note', kind: '記事', published: true, live: null, sync });
    process.stdout.write(JSON.stringify({
      approval: summarizePlan([{ status: 'blocked', blocker: 'approval', abort: null, needsPdfPull: false }]).approval,
      missing: drift(row(null), 'body').state,
      synced: drift(row({ status: 'synced', parts: [], blocker: null }), 'body').state,
    }));
  `);
  assert.deepEqual(out, { approval: 1, missing: 'unknown', synced: 'ok' });
});
