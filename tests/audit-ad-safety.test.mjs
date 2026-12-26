/** audit-ad-safety.test.mjs — 全ページの広告の検査: 書き出した HTML から公開 URL を漏れなく作り、画面幅の書き間違いを通さない */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listBuiltRoutes, parseViewports } from '../scripts/checks/audit-ad-safety.mjs';

test('トップ・下の階層・index を公開 URL に直し、404 と所有権の確認ファイルは数えない', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ad-safety-'));
  try {
    mkdirSync(join(dir, 'exam/a'), { recursive: true });
    for (const f of ['index.html', '404.html', '_not-found.html', 'googleabc123.html', 'exam.html', 'exam/a/index.html', 'exam/a/b.html', 'feed.xml']) writeFileSync(join(dir, f), '');
    assert.deepEqual(listBuiltRoutes(dir), ['/', '/exam', '/exam/a', '/exam/a/b']);
  } finally { rmSync(dir, { recursive: true }); }
});

test('画面幅は「幅x高さ」だけを受け取る', () => {
  assert.deepEqual(parseViewports('390x844,1366x768').map((v) => v.key), ['390x844', '1366x768']);
  assert.throws(() => parseViewports('390'), /書き方が違う/);
});
