import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const CLI = join(REPO_ROOT, 'scripts/checks/validate-mdx.mjs');
const run = (files) => spawnSync(process.execPath, [CLI, ...files], { encoding: 'utf8' });

function withFiles(count, broken, fn) {
  const dir = mkdtempSync(join(tmpdir(), 'validate-mdx-'));
  try {
    const files = Array.from({ length: count }, (_, i) => {
      const file = join(dir, `a${i}.mdx`);
      writeFileSync(file, `---\ntitle: t\n---\n${broken.includes(i) ? '<Callout>閉じていない' : '本文'}\n`);
      return file;
    });
    return fn(files);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('worker に分けても全件を検査し、件数を合計で出す', () => {
  withFiles(120, [], (files) => {
    const r = run(files);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /120 MDX files \([2-9]\d* workers\)/);
    assert.match(r.stdout, /All 120 MDX files validated/);
  });
});

test('どの worker に当たった壊れた MDX も失敗にする', () => {
  withFiles(120, [0, 1, 119], (files) => {
    const r = run(files);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /3 error\(s\) found/);
    for (const i of [0, 1, 119]) assert.ok(r.stderr.includes(files[i]), `a${i}.mdx が報告に無い`);
  });
});

test('対象 0 件は合格にしない', () => {
  assert.equal(run(['/nonexistent/x.mdx']).status, 1);
});
