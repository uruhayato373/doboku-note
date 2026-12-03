import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { noteMagazines } from '../scripts/lib/note-catalog.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

test('DN-1370: 台帳の正本（products.json）は生成物 note-magazines.ts と同じ id の集合を持つ', () => {
  const ids = noteMagazines(REPO_ROOT).map((m) => m.id);
  const ts = readFileSync('src/lib/note-magazines.ts', 'utf8');
  const tsIds = [...ts.matchAll(/^\s+id: '([^']+)'/gm)].map((m) => m[1]);
  assert.ok(ids.length > 50, `マガジンが ${ids.length} 件しかない`);
  assert.deepEqual([...ids].sort(), [...tsIds].sort());
});

test('DN-1370: note の検査は TS を正規表現で読まず、note API を自前の curl で取らない', () => {
  for (const f of ['scripts/checks/check-magazine-membership.mjs', 'scripts/checks/verify-note-magazines.mjs', 'scripts/checks/audit-note-funnel.mjs', 'scripts/build/build-note-published-index.mjs']) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /readFileSync\([^)]*note-magazines\.ts|SOT_PATH|magSrc/, f);
  }
  for (const f of ['scripts/checks/check-note-live-tags.mjs', 'scripts/checks/audit-note-funnel.mjs']) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /note\.com\/api\/v3\/notes/, f);
  }
});
