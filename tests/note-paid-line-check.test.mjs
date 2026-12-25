// DN-1357: 公開済み記事を更新する 3 つの道具（publishLive・note-append-cta・note-convert-to-paid）も、
// 有料の添付が無料側へ漏れていたら「更新する」を押さずに止まることの回帰テスト。note へは接続しない。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publishLive } from '../scripts/lib/note-live-publish.mjs';
import { attachmentSideVerdict, readBoundarySeq } from '../scripts/lib/note-paid-boundary.mjs';
import { checkPaidLine, freeAttachmentsOf } from '../scripts/lib/note-paid-line-check.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const LINE = { tag: 'BUTTON', text: 'このラインより先を有料にする' };
const HEADING = { tag: 'H2', text: '試験問題 1' };
const FILE = { tag: 'FILE', text: '解答集.pdf' };
const INTRO = { tag: 'P', text: '無料部分' };
const SAFE = [INTRO, LINE, HEADING, FILE];
const LEAKED = [INTRO, FILE, LINE, HEADING];
const NOTE = 'n000000000000'; // 実在しない noteId（原稿が見つからない＝無料の添付は無い扱い）

/** 公開設定の画面のまねごと。押したボタンを clicked に残す。 */
function fakePage(seq) {
  const clicked = [];
  const button = (name) => ({
    count: async () => (['公開に進む', '有料エリア設定', '更新する', 'いいえ'].includes(name) ? 1 : 0),
    first: () => ({ click: async () => { clicked.push(name); } }),
  });
  return {
    clicked,
    getByRole: (_role, { name }) => button(name),
    screenshot: async () => {},
    evaluate: async (fn) => {
      if (fn === readBoundarySeq) return seq;
      return String(fn).includes('data-np-target') && String(fn).includes('headingIndex') ? { ok: true } : true;
    },
  };
}

/** 画面を待つ sleep を飛ばして実行する。 */
async function withoutWaiting(fn) {
  const { setTimeout: original } = globalThis;
  globalThis.setTimeout = (callback, _ms, ...args) => original(callback, 0, ...args);
  try { return await fn(); } finally { globalThis.setTimeout = original; }
}

const ROUTES = { 境界を置き直す: {}, 境界を保つ: { keepBoundary: true }, ラインに触らない: { preserveLines: true } };
for (const [name, options] of Object.entries(ROUTES)) {
  test(`publishLive（${name}）は添付が無料側にあれば更新しない・有料側なら更新する`, async () => {
    const report = {};
    const leaked = fakePage(LEAKED);
    assert.equal(await withoutWaiting(() => publishLive(leaked, NOTE, undefined, true, { ...options, report })), false);
    assert.equal(report.reason, 'boundary');
    assert.ok(leaked.clicked.includes('有料エリア設定') && !leaked.clicked.includes('更新する'));

    const safe = fakePage(SAFE);
    assert.equal(await withoutWaiting(() => publishLive(safe, NOTE, undefined, true, options)), true);
    assert.ok(safe.clicked.includes('更新する'));
  });
}

test('publishLive は境界がずれていれば更新しない・無料記事は添付の検査をしない', async () => {
  const shifted = fakePage([INTRO, LINE, { tag: 'P', text: '有料のはずの段落' }, HEADING]);
  assert.equal(await withoutWaiting(() => publishLive(shifted, NOTE, undefined, true)), false);
  assert.ok(!shifted.clicked.includes('更新する'));
  const free = fakePage(LEAKED);
  assert.equal(await withoutWaiting(() => publishLive(free, NOTE, undefined, false, { membershipLock: true })), true);
  assert.ok(!free.clicked.includes('有料エリア設定'));
});

test('ラインの位置を読めないのに添付があれば通さない・添付が無ければ通す', () => {
  assert.equal(attachmentSideVerdict([INTRO, FILE]).attachmentsOk, false);
  assert.equal(attachmentSideVerdict([INTRO]).attachmentsOk, true);
  assert.deepEqual(attachmentSideVerdict(LEAKED).leakedFiles, ['解答集.pdf']);
});

test('原稿の freeAttachments に書いた添付だけ、無料側にあっても通す', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dn1357-line-'));
  try {
    const dir = join(root, 'content/note/sample');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'article.md'), '---\nnoteId: n0123456789ab\nfreeAttachments: "見本.pdf"\n---\n\n本文\n');
    assert.deepEqual(freeAttachmentsOf('n0123456789ab', { root }), ['見本.pdf']);
    assert.deepEqual(freeAttachmentsOf('nffffffffffff', { root }), []);
    const sample = [INTRO, { tag: 'FILE', text: '見本.pdf' }, LINE, HEADING, FILE];
    for (const boundary of ['試験問題|予想問題', '']) {
      assert.equal((await checkPaidLine(fakePage(sample), 'n0123456789ab', { boundary, root })).ok, true);
      assert.equal((await checkPaidLine(fakePage(sample), 'nffffffffffff', { boundary, root })).ok, false);
      assert.equal((await checkPaidLine(fakePage([FILE, ...sample]), 'n0123456789ab', { boundary, root })).ok, false);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('3 つの道具は共通の検査を「更新する」より前に呼び、自前の判定を持たない', () => {
  for (const [file, calls] of [['lib/note-live-publish.mjs', 2], ['note/note-append-cta.mjs', 2], ['note/note-convert-to-paid.mjs', 1]]) {
    const src = readFileSync(join(REPO_ROOT, 'scripts', file), 'utf8');
    assert.equal(src.match(/await checkPaidLine\(/g)?.length, calls, file);
    assert.doesNotMatch(src, /between === 0/, `${file} に自前の境界判定が残っている`);
  }
  for (const file of ['note-append-cta.mjs', 'note-convert-to-paid.mjs']) {
    const src = readFileSync(join(REPO_ROOT, 'scripts/note', file), 'utf8');
    assert.ok(src.lastIndexOf('await checkPaidLine(') < src.lastIndexOf('更新する'), file);
    // 検査が NG なら、その行で中断へ進む（append は exit 11、convert は次の記事へ）
    assert.match(src, /if \(!(?:v|\(await checkPaidLine\(page, NOTE, \{ tag: '\[6b\]' \}\)\))\.ok\) \{ console\.error\(.*(?:process\.exit\(11\)|continue); \}/, file);
  }
});
