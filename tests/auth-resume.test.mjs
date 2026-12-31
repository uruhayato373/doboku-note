import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { datasetPath } from '../scripts/lib/datasets.mjs';
import { interruptedStages, resumeAfterLogin } from '../scripts/lib/auth-resume.mjs';

test('実行入口は前回の記録から対象を絞り、収集用のスクリプトへ渡す', () => {
  const root = mkdtempSync(join(tmpdir(), 'weekly-duo-'));
  try {
    const path = join(root, datasetPath('state.weekly-collect'));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ runs: [run] }));
    const calls = [];
    const options = { root, env: {}, run: (cmd, args) => { calls.push([cmd, ...args]); return { status: 0 }; } };
    assert.equal(resumeAfterLogin(['google'], options), true);
    assert.equal(resumeAfterLogin(['note'], options), true);
    assert.deepEqual(calls, [['bash', join(root, 'scripts/scheduled/weekly-review.sh'), '--after-login', 'note']]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

const failed = id => ({ id, status: 'failed', causes: ['login'] });
const run = { finishedAt: new Date().toISOString(), stages: ['auth','a8','kdp','note-traffic','note-sales','note-sync','gsc','coconala'].map(failed) };

test('ログインに成功したサービスの失敗だけを再開し、同期や申請は行わない', () => {
  assert.deepEqual(interruptedStages([run], ['note','google','unknown']), ['note-traffic','note-sales']);
  assert.deepEqual(interruptedStages([run, { ...run, stages: [{ id: 'note-sales', status: 'ok' }] }], ['note']), ['note-traffic']);
  assert.deepEqual(interruptedStages([run, { ...run, afterLogin: true }], ['a8']), []);
});
test('古い失敗・起動の競合・通信失敗・書き戻し待ち・再帰は対象外', () => {
  for (const extra of [{ finishedAt: '2001-01-01' }, { commit: { problem: 'busy' } },
    { stages: [{ ...failed('kdp'), causes: ['launch-blocked','login'] }] }, { stages: [{ ...failed('kdp'), causes: [] }] }]) {
    assert.deepEqual(interruptedStages([{ ...run, ...extra }], ['kdp']), []);
  }
  assert.equal(resumeAfterLogin(['note'], { env: { DOBOKU_WEEKLY_COLLECT: '1' }, run: () => assert.fail() }), true);
});
