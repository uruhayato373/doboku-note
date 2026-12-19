import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const tsx = (code) => JSON.parse(execFileSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', code], { cwd: ROOT, encoding: 'utf8' }));

test('dnRefs: 入れ子・重複・EXP との区別・該当なし', () => {
  const out = tsx(`
    import { dnRefs } from './tools/admin-app/src/lib/dn-refs.ts';
    process.stdout.write(JSON.stringify({
      nested: dnRefs({ a: 'DN-0200 と DN-0100', h: [{ note: ['DN-0100', 'EXP-012 DN-12345x'] }], n: 3, z: null }),
      none: dnRefs({ t: 'EXP-001 だけ', x: 'DN-12 DN-ABCD' }),
      scalar: dnRefs(undefined),
    }));
  `);
  assert.deepEqual(out.nested, ['DN-0100', 'DN-0200']);
  assert.deepEqual(out.none, []);
  assert.deepEqual(out.scalar, []);
});

test('dnsByExperiment / experimentDns: バックログ側の EXP 参照を DN に結ぶ', () => {
  const out = tsx(`
    import { dnsByExperiment, experimentDns } from './tools/admin-app/src/lib/dn-refs.ts';
    const by = dnsByExperiment([
      { id: 'DN-0300', title: 'a', body: '起点は EXP-011 の結果' },
      { id: 'DN-0250', title: 'EXP-011 を閉じる', body: '' },
      { id: null, title: 'EXP-011', body: '' },
      { id: 'DN-0400', title: 'b', body: '無関係' },
    ]);
    process.stdout.write(JSON.stringify({
      both: experimentDns({ id: 'EXP-011', notes: 'DN-0100' }, by),
      none: experimentDns({ id: 'EXP-099' }, by),
    }));
  `);
  assert.deepEqual(out.both, ['DN-0100', 'DN-0250', 'DN-0300']);
  assert.deepEqual(out.none, []);
});
