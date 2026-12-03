import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { analyze, compare } from '../scripts/checks/check-architecture.mjs';

const CLI = new URL('../scripts/checks/check-architecture.mjs', import.meta.url).pathname;

function tree(files) {
  const root = mkdtempSync(join(tmpdir(), 'arch-'));
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
}

const block = (tag) => Array.from({ length: 16 }, (_, i) => `const value_${i} = compute("${tag}", ${i});`).join('\n');

const BASE = {
  'src/lib/a.ts': "import { b } from './b';\nexport const a = 1;\n",
  'src/lib/b.ts': "import { a } from './a';\nexport const b = 2;\n",
  'src/lib/loader.ts': "export const load = () => import('@/components/ui/Button');\n",
  'src/lib/types-only.ts': "import type { X } from '@/components/home/Hero';\nexport type Y = X;\n",
  'src/components/ui/Button.tsx': "export const Button = () => null;\n",
  'src/components/home/Hero.tsx': "import { Button } from '@/components/ui/Button';\nexport type X = 1;\n",
  'scripts/lib/x.mjs': `${block('x')}\n`,
  'scripts/ops/y.mjs': `${block('x')}\n`,
};

test('analyze: 循環・重複を拾い、動的 import と型だけの import は層の違反にしない', () => {
  const r = analyze(tree(BASE));
  assert.deepEqual(r.keys.cycle, ['src/lib/a.ts ↔ src/lib/b.ts']);
  assert.deepEqual(r.keys.duplicate, ['scripts/lib/x.mjs ⇄ scripts/ops/y.mjs']);
  assert.deepEqual(r.keys.layer, []);
  assert.ok(r.scanned.files > 0 && r.scanned.edges > 0);
});

test('analyze: lib → components の静的 import と ui → 機能別は層の違反', () => {
  const r = analyze(tree({
    ...BASE,
    'src/lib/bad.ts': "import { Hero } from '../components/home/Hero';\n",
    'src/components/ui/Card.tsx': "import { Hero } from '@/components/home/Hero';\n",
  }));
  assert.deepEqual(r.keys.layer, [
    'lib-to-ui src/lib/bad.ts → src/components/home/Hero.tsx',
    'ui-to-feature src/components/ui/Card.tsx → src/components/home/Hero.tsx',
  ]);
});

test('compare: baseline にあるキーは通し、無いキーだけ失敗にする', () => {
  const now = { layer: ['k1', 'k2'], cycle: [], size: [], duplicate: [] };
  assert.equal(compare(now, { layer: ['k1', 'k2'] }).ok, true);
  const r = compare(now, { layer: ['k1', 'k0'] });
  assert.equal(r.ok, false);
  assert.deepEqual(r.added.layer, ['k2']);
  assert.deepEqual(r.removed.layer, ['k0']);
});

test('CLI: baseline 作成後は exit 0、新しい違反で exit 1、走査 0 件は exit 1', () => {
  const root = tree(BASE);
  const baseline = join(root, 'baseline.json');
  const run = (...a) => spawnSync(process.execPath, [CLI, '--root', root, '--baseline', baseline, ...a], { encoding: 'utf8' });
  assert.equal(run('--update-baseline').status, 0);
  assert.equal(run().status, 0);
  writeFileSync(join(root, 'src/components/ui/Bad.tsx'), "import { Hero } from '../home/Hero';\n");
  const r = run();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /ui-to-feature|Bad\.tsx/);

  const empty = mkdtempSync(join(tmpdir(), 'arch-empty-'));
  assert.equal(spawnSync(process.execPath, [CLI, '--root', empty, '--baseline', baseline], { encoding: 'utf8' }).status, 1);
});
