// DN-1553: note の週次の照合は、取得できなかったものを合格や指摘に数えない。note へは接続しない（偽の curl）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';
import { auditMagazine, membershipExitCode } from '../scripts/checks/check-magazine-membership.mjs';
import { buildStages, stageStatus } from '../scripts/lib/weekly-collect-plan.mjs';

const noteStatusStage = () => buildStages({ today: '2026-10-24' }).find((s) => s.id === 'note-status');

for (const [name, response] of [
  ['HTML の応答', '<html>429 Too Many Requests</html>'],
  ['not_found でない error の応答', '{"error":{"type":"too_many_requests"}}'],
]) {
  test(`公開状態の取得が全件失敗（${name}）なら exit 2 で、週次の段は failed`, { skip: process.platform === 'win32' }, () => {
    const bin = mkdtempSync(join(tmpdir(), 'dn1553-'));
    try {
      writeFileSync(join(bin, 'curl'), `#!/bin/sh\necho '${response}'\n`);
      writeFileSync(join(bin, 'sleep'), '#!/bin/sh\n'); // 取り直しの待ちを飛ばす
      chmodSync(join(bin, 'curl'), 0o755);
      chmodSync(join(bin, 'sleep'), 0o755);
      // --snapshot は付けない（記録を書き換えない）
      const r = spawnSync('node', ['scripts/checks/verify-note-status.mjs', '--ci', '--json'], {
        cwd: ROOT, encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }, timeout: 300_000, maxBuffer: 64 * 1024 * 1024,
      });
      const out = JSON.parse(r.stdout);
      assert.ok(out.fetchTargets > 0);
      assert.equal(out.fetchFail, out.fetchTargets);
      assert.equal(r.status, 2);
      const stage = noteStatusStage();
      assert.equal(stageStatus(stage, stage.commands.map((_, i) => (i === 0 ? r.status : 0))), 'failed');
    } finally {
      rmSync(bin, { recursive: true, force: true });
    }
  });
}

test('収録記事を取得できなかったマガジンがあると、価格欄の件数が合っても --ci は合格しない', () => {
  const row = (liveCount) => auditMagazine({ id: 'sample', labels: ['見本'], repoCount: 3, entry: { declared: { n: 3 } }, liveCount });
  assert.equal(row(null).ok, true);
  assert.equal(membershipExitCode({ ci: true, rows: [row(3), row(null)] }), 2);
  assert.equal(membershipExitCode({ ci: false, rows: [row(3), row(null)] }), 0);
  assert.equal(membershipExitCode({ ci: true, rows: [row(3)] }), 0);
  assert.equal(membershipExitCode({ ci: true, rows: [row(2)] }), 1);
  const stage = noteStatusStage();
  const at = stage.commands.findIndex((c) => c.argv[0].includes('check-magazine-membership'));
  assert.equal(stageStatus(stage, stage.commands.map((_, i) => (i === at ? 2 : 0))), 'failed');
});
