// tests/note-draft-guard.test.mjs — 残った下書きを公開してしまう更新を止める（DN-1534・架空の記事）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { listFiles } from '../scripts/lib/fs-walk.mjs';
import { requireNoStrayDraft, strayDraftVerdict } from '../scripts/lib/note-draft-guard.mjs';

test('公開中で下書きが無い記事だけ開ける。未公開の記事は下書きそのものを直すので通す', () => {
  assert.equal(strayDraftVerdict({ status: 'published', hasDraft: false }).ok, true);
  assert.equal(strayDraftVerdict({ status: 'draft', hasDraft: true }).ok, true);
  assert.equal(strayDraftVerdict({ status: 'published', hasDraft: true }).ok, false);
});

test('状態を読めない・下書きの欄が無いときは「下書き無し」と扱わない', async () => {
  assert.equal(strayDraftVerdict(null).ok, false);
  assert.equal(strayDraftVerdict({ status: 'published', hasDraft: null }).ok, false);
  await assert.rejects(requireNoStrayDraft({}, 'n000000', { read: async () => null }), /stray-draft/);
  await requireNoStrayDraft({}, 'n000000', { read: async () => ({ status: 'published', hasDraft: false }) });
});

test('下書きの続きを公開できる CLI は、止めるときに指定の仕方を示し、追記だけでは素通りさせない', async () => {
  const read = async () => ({ status: 'published', hasDraft: true });
  await assert.rejects(requireNoStrayDraft({}, 'n000000', { read, hint: '--allow-draft を足す' }), /--allow-draft を足す/);
  const cta = readFileSync(join(REPO_ROOT, 'scripts/note/note-append-cta.mjs'), 'utf8');
  assert.match(cta, /const ALLOW_DRAFT = SAVE_ONLY && argv\.includes\('--allow-draft'\)/);
});

test('公開中の記事の編集画面を開いて更新する処理は、すべて下書きの検査を通す', () => {
  // 開いても公開しない・記事を消す・新しく公開する処理は対象外
  const exempt = new Set(['note-publish.mjs', 'note-publish-discover.mjs', 'note-delete-note.mjs']);
  const files = listFiles(join(REPO_ROOT, 'scripts/note'), { ext: '.mjs' }).filter((f) => /goto\(\s*(?:editUrl|`https:\/\/editor\.note\.com\/notes\/\$\{)/.test(readFileSync(f, 'utf8')));
  const targets = files.filter((f) => !exempt.has(f.split('/').at(-1)));
  assert.ok(targets.length >= 12, `対象 ${targets.length} 本`);
  const missing = targets.filter((f) => !/requireNoStrayDraft\(|strayDraftVerdict\(|hasDraft\b/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(missing, []);
});
