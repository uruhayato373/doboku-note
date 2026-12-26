// DN-1552: note の反映は、状態を確かめられないときに先へ進まない（有料の設定画面・下書きの有無・2 つの台帳）。
// note へは接続しない。
/* global console, URL */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { publishLive } from '../scripts/lib/note-live-publish.mjs';
import { authorBodyState, strayDraftVerdict } from '../scripts/lib/note-draft-guard.mjs';
import { clearAborted, readAborted, recordAbort } from '../scripts/lib/note-sync-plan.mjs';
import { loadState, recordPublishedHash, STATE } from '../scripts/lib/note-republish-hash.mjs';

const ABORT_LEDGER = '.claude/state/note-update-aborted.json';
const BROKEN = '{"aborted": [<<<<<<< HEAD';

function tmpRoot(t) {
  const root = mkdtempSync(join(tmpdir(), 'dn1552-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
function put(root, rel, text) {
  mkdirSync(join(root, rel, '..'), { recursive: true });
  writeFileSync(join(root, rel), text);
}

for (const [name, options] of Object.entries({
  境界を置き直す: {}, 境界を保つ: { keepBoundary: true }, ラインに触らない: { preserveLines: true }, 末尾へ置く: { paidLineBottom: true },
})) {
  test(`publishLive（${name}）は有料記事に「有料エリア設定」が無ければ更新しない`, async () => {
    const clicked = [];
    const page = {
      getByRole: (_role, { name: label }) => ({
        count: async () => (['公開に進む', '更新する', 'いいえ'].includes(label) ? 1 : 0),
        first: () => ({ click: async () => { clicked.push(label); } }),
      }),
      screenshot: async () => {},
      evaluate: async () => true,
    };
    const report = {};
    const { setTimeout: original } = globalThis;
    globalThis.setTimeout = (callback, _ms, ...args) => original(callback, 0, ...args);
    try {
      assert.equal(await publishLive(page, 'n000000000000', undefined, true, { ...options, report }), false);
    } finally { globalThis.setTimeout = original; }
    assert.equal(report.reason, 'paid-area-missing');
    assert.ok(!clicked.includes('更新する'));
  });
}

test('has_draft が応答に無ければ null のまま判定へ渡り、開かない', () => {
  const missing = authorBodyState({ body: '<p>本文</p>', status: 'published' });
  assert.equal(missing.hasDraft, null);
  assert.equal(strayDraftVerdict(missing).ok, false);
  assert.equal(strayDraftVerdict(authorBodyState({ status: 'published', has_draft: false })).ok, true);
  assert.equal(strayDraftVerdict(authorBodyState({ status: 'published', has_draft: true })).ok, false);
});

test('中断台帳: ファイルが無ければ空・壊れていれば投げて上書きしない', (t) => {
  const root = tmpRoot(t);
  assert.deepEqual(readAborted(root), []);
  for (const text of [BROKEN, '{}', 'null']) {
    put(root, ABORT_LEDGER, text);
    assert.throws(() => readAborted(root));
    assert.throws(() => recordAbort(root, 'n1', 'x'));
    assert.throws(() => clearAborted(root, 'n1'));
    assert.equal(readFileSync(join(root, ABORT_LEDGER), 'utf8'), text);
  }
});

test('中断台帳: 記録と解除ができ、書けないときは投げる', (t) => {
  const root = tmpRoot(t);
  recordAbort(root, 'n1', 'boundary');
  recordAbort(root, 'n2', 'img-lost');
  recordAbort(root, 'n1', 'toc-failed');
  assert.deepEqual(readAborted(root).map((a) => [a.noteId, a.reason]), [['n2', 'img-lost'], ['n1', 'toc-failed']]);
  clearAborted(root, 'n2');
  assert.deepEqual(readAborted(root).map((a) => a.noteId), ['n1']);
  const blocked = tmpRoot(t);
  writeFileSync(join(blocked, '.claude'), 'ディレクトリを作れない');
  assert.throws(() => recordAbort(blocked, 'n1', 'boundary'));
});

test('再公開ハッシュの台帳: 壊れていれば投げ、記録しても上書きしない', (t) => {
  const root = tmpRoot(t);
  const previous = process.cwd();
  t.after(() => process.chdir(previous));
  process.chdir(root);
  assert.deepEqual(loadState(), { version: 1, hashes: {} });
  put(root, 'content/note/a/article.md', '本文\n');
  t.mock.method(console, 'error', () => {});
  for (const text of ['{"hashes": {<<<<<<< HEAD', '{}']) {
    put(root, STATE, text);
    assert.throws(() => loadState());
    assert.equal(recordPublishedHash('content/note/a/article.md'), false);
    assert.equal(readFileSync(join(root, STATE), 'utf8'), text);
  }
});

test('本文の反映 2 本は、ブラウザを開く前に台帳を読み、下書きの有無は共通の判定を使う', () => {
  for (const file of ['note-update-body.mjs', 'note-patch-body.mjs']) {
    const src = readFileSync(new URL(`../scripts/note/${file}`, import.meta.url), 'utf8');
    assert.ok(src.indexOf('\nloadState();') > 0 && src.indexOf('\nloadState();') < src.indexOf('await launchNoteContext()'), file);
    assert.doesNotMatch(src, /!!d\.has_draft/);
  }
  assert.match(readFileSync(new URL('../scripts/note/note-patch-body.mjs', import.meta.url), 'utf8'), /strayDraftVerdict\(pre\)/);
});
