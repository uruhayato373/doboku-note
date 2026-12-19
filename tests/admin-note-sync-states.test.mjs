import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const tsx = (code) => JSON.parse(execFileSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', code], { cwd: ROOT, encoding: 'utf8' }));

test('summarizePlan: 反映待ち・止まり・承認待ち・PDF 取り寄せを分ける', () => {
  const out = tsx(`
    import { summarizePlan } from './tools/admin-app/src/lib/note-sync.ts';
    const it = (status, blocker, abort, needsPdfPull = false) => ({ status, blocker, abort, needsPdfPull });
    process.stdout.write(JSON.stringify(summarizePlan([
      it('ready', null, null, true), it('ready', null, null),
      it('blocked', 'boundary', null), it('blocked', 'trial-guard', null), it('blocked', 'meta', null),
      it('blocked', 'aborted', { reason: 'img-lost', at: 'x' }), it('blocked', 'aborted', { reason: 'cover-failed', at: 'x' }),
      it('blocked', 'image-missing', null),
    ])));
  `);
  assert.deepEqual(out, { ready: 2, blocked: 6, approval: 4, pdfPull: 1 });
});

test('summarizeRun: 成功・失敗・保留・未着手を数え、記録が無ければ null', () => {
  const out = tsx(`
    import { summarizeRun } from './tools/admin-app/src/lib/note-sync.ts';
    const run = (articles) => ({ startedAt: 's', finishedAt: 'f', articles, magazines: { attempted: 0, updated: [], failed: [] }, problems: [] });
    process.stdout.write(JSON.stringify({
      full: summarizeRun(run({ selected: 10, attempted: 6, updated: [1,2,3].map((n) => ({ path: 'p' + n, parts: [] })), failed: [{ path: 'x', reason: 'r' }], deferred: [{ path: 'd' }] })),
      noSelected: summarizeRun(run({ attempted: 1, updated: [], failed: [] })),
      none: summarizeRun(undefined),
    }));
  `);
  assert.deepEqual([out.full.updated, out.full.failed, out.full.deferred, out.full.unprocessed], [3, 1, 1, 5]);
  assert.equal(out.noSelected.unprocessed, null, '選んだ件数の記録が無ければ未着手は推測しない');
  assert.equal(out.noSelected.deferred, null);
  assert.equal(out.none, null);
});
