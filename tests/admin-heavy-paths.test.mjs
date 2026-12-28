/**
 * admin-heavy-paths.test.mjs — 管理画面の重い経路が子プロセスを起動しないことを固定する（DN-1373）
 * 1. 外枠（左メニュー）は台帳を読まず、索引の作り直しを起動しない
 * 2. note 一覧は索引の同期状態を読む（noteSyncPlan の子プロセスを使わない）
 * 3. 全チャネルの状態の Kindle は loadKindleView（git log・原稿・ロイヤリティ）でなくカタログを読む
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const read = (p) => readFileSync(join(REPO_ROOT, 'tools/admin-app/src', p), 'utf8');
const between = (s, from, to) => s.slice(s.indexOf(from), s.indexOf(to, s.indexOf(from)));

test('外枠は台帳を読まない（全画面で索引の作り直しを起動しない）', () => {
  assert.doesNotMatch(read('app/layout.tsx'), /lib\/ledger/);
  // 台帳の画面は作り直す
  assert.match(read('app/content/ledger/page.tsx'), /loadLedgerView\(\)/);
});

test('note 一覧は索引から同期状態を読み、子プロセスを起動しない', () => {
  const page = read('app/content/note/page.tsx');
  assert.match(page, /noteSyncPlanFromIndex\(\)/);
  assert.doesNotMatch(page, /noteSyncPlan\(\)/);
  const sync = read('lib/note-sync.ts');
  const fromIndex = between(sync, 'export function noteSyncPlanFromIndex', 'export function noteSyncRuns');
  assert.doesNotMatch(fromIndex, /execFileSync|spawn|exec\(/);
  assert.match(fromIndex, /readNoteIndex\(\)/);
  // 読めないときは 0 件に化けさせない
  assert.match(fromIndex, /ok: false/);
});

test('Kindle の状態集計はカタログだけを読む', () => {
  const life = read('lib/lifecycle.ts');
  const fn = between(life, 'async function kindleLifecycle', 'async function instagramLifecycle');
  assert.match(fn, /loadKindleCatalog\(\)/);
  assert.doesNotMatch(fn, /loadKindleView\(/);
  assert.doesNotMatch(life, /from '\.\/kindle'/);
});
