// 広告で分けない区間（src/config/ad-guard.ts）。目印がどこにも付いていない区間・一覧に無い目印・区間の部品が手動の枠を持つことを止める。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { listFiles } from '../scripts/lib/fs-walk.mjs';

// 一覧は画面の部品からは読まない（adGuard() の型だけが使う）ので、ソースから名前を拾う
const zones = [...readFileSync('src/config/ad-guard.ts', 'utf8').split('AD_GUARD_ZONES = {')[1].split('} as const')[0].matchAll(/^ {2}'?([a-z-]+)'?:/gmu)].map((m) => m[1]);
const files = listFiles(join(process.cwd(), 'src'), { ext: ['.ts', '.tsx'] })
  .filter((f) => !f.endsWith('ad-guard.ts')).map((path) => ({ path, text: readFileSync(path, 'utf8') }));
const used = files.flatMap(({ path, text }) => [...text.matchAll(/adGuard\(['"]([a-z]+)['"]\)|\bad-guard-([a-z]+)/g)].map((m) => ({ zone: m[1] ?? m[2], path, text })));

test('一覧の区間はすべて画面の部品に付いていて、一覧に無い名前は使わない', () => {
  assert.ok(files.length > 300, `読んだファイルが少なすぎる: ${files.length}`);
  assert.deepEqual([...new Set(used.map((u) => u.zone))].sort(), zones.sort());
});

test('区間を持つ部品は、手動の AdSense の枠を中に置かない', () => {
  const allowed = [];
  for (const { path, text } of used) if (/<AdSlot\b/.test(text)) allowed.push(path);
  assert.deepEqual(allowed, []);
});

test('手順書が、すべての区間の目印を運営者に渡している', () => {
  const doc = readFileSync('docs/operations/AdSense自動広告の除外エリア.md', 'utf8');
  for (const zone of zones) assert.ok(doc.includes(`ad-guard-${zone}`), `手順書に無い: ad-guard-${zone}`);
});
