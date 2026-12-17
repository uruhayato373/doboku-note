// DN-1357: note 公開で下書きの PDF 添付が消えても検知できなかった・note-attach-file が paidBoundary を読まなかった回帰テスト。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { countLiveAttachments } from '../scripts/lib/note-attach.mjs';
import {
  DEFAULT_PAID_BOUNDARY, boundaryHeadingRe, boundaryVerdict, findArticleForNote, frontmatterValue, pdfAttachmentGate, resolvePaidBoundary,
} from '../scripts/lib/note-paid-boundary.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

function livePage(count, { gotoThrows = false } = {}) {
  const visited = [];
  return {
    visited,
    goto: async (url) => { visited.push(url); if (gotoThrows) throw new Error('net::ERR'); },
    waitForTimeout: async () => {},
    evaluate: async (fn) => (String(fn).includes('attachments') ? count : undefined),
  };
}

test('PDF のある記事の公開後に添付 0 件なら失敗（exit 9）', async () => {
  const page = livePage(0);
  const liveCount = await countLiveAttachments(page, 'https://note.com/x/n/n0123456789ab');
  assert.equal(liveCount, 0);
  assert.deepEqual(page.visited, ['https://note.com/x/n/n0123456789ab']);
  const gate = pdfAttachmentGate({ pdfCount: 1, liveCount });
  assert.equal(gate.ok, false);
  assert.equal(gate.exitCode, 9);
});

test('公開ページを数えられないときも失敗にする（0 件と区別するが通さない）', async () => {
  const liveCount = await countLiveAttachments(livePage(0, { gotoThrows: true }), 'https://note.com/x/n/n0123456789ab');
  assert.equal(liveCount, null);
  const gate = pdfAttachmentGate({ pdfCount: 2, liveCount });
  assert.equal(gate.ok, false);
  assert.equal(gate.exitCode, 9);
  assert.match(gate.reason, /数えられない/);
});

test('2冊必要な記事は1件では通さない', () => {
  assert.equal(pdfAttachmentGate({pdfCount:2, liveCount:1}).exitCode, 9);
  assert.equal(pdfAttachmentGate({pdfCount:2, liveCount:2}).ok, true);
});
test('添付が必要数あれば通す・PDF の無い記事は数えずに通す', async () => {
  assert.equal(pdfAttachmentGate({ pdfCount: 1, liveCount: await countLiveAttachments(livePage(1), 'u') }).ok, true);
  assert.deepEqual(pdfAttachmentGate({ pdfCount: 0, liveCount: null }), { ok: true, exitCode: 0, reason: 'PDF なし' });
});

test('note-publish は [14] で添付を実測してゲートに掛け、添付のある下書きは本文を消す前に止める', () => {
  const src = readFileSync(join(REPO_ROOT, 'scripts/note/note-publish.mjs'), 'utf8');
  assert.match(src, /countLiveAttachments\(page,/);
  assert.match(src, /pdfAttachmentGate\(\{ pdfCount: pdfs\.length, liveCount \}\)/);
  assert.match(src, /process\.exitCode = gate\.exitCode/);
  const guard = src.indexOf('const draftFiles = await listAttachedFiles(page)');
  const wipe = src.indexOf("'Meta+a'");
  assert.ok(guard > 0 && wipe > guard, '下書きの添付確認は select-all → Delete より前に置く');
  assert.match(src.slice(guard, wipe), /process\.exit\(3\)/);
});

test('paidBoundary の記事で note-attach-file の境界検証が通る', () => {
  const root = mkdtempSync(join(tmpdir(), 'dn1357-'));
  try {
    const dir = join(root, 'content/note/survey/r08');
    mkdirSync(join(dir, 'pdf'), { recursive: true });
    writeFileSync(join(dir, 'article.md'), '---\ntitle: "測量士補 過去問"\nnoteId: nc51711736b6f\npaidBoundary: "PDF のダウンロードと使い方"\n---\n\n本文\n');
    writeFileSync(join(dir, 'article-other.md'), '---\nnoteId: n000000000000\n---\n');
    const pdf = join(dir, 'pdf', 'survey.pdf');
    writeFileSync(pdf, '%PDF');

    const article = findArticleForNote(pdf, 'nc51711736b6f');
    assert.equal(article.path, join(dir, 'article.md'));
    const boundary = resolvePaidBoundary({ cli: '', paidBoundary: frontmatterValue(article.raw, 'paidBoundary') });
    assert.equal(boundary, 'PDF のダウンロードと使い方');

    // 有料エリア画面: ラインの直後が paidBoundary の見出し
    const seq = [
      { tag: 'H2', text: 'この教材について' },
      { tag: 'P', text: '無料部分' },
      { tag: 'BUTTON', text: 'このラインより先を有料にする' },
      { tag: 'H2', text: 'PDF のダウンロードと使い方' },
      { tag: 'P', text: '有料部分' },
    ];
    assert.equal(boundaryVerdict(seq, boundary).boundaryBeforeExam, true);
    // 旧実装（既定の「試験問題|予想問題」固定）では見出しが無く NG＝exit 8 だった
    assert.equal(boundaryVerdict(seq, DEFAULT_PAID_BOUNDARY).boundaryBeforeExam, false);
    // ラインと見出しの間に本文があれば NG（無料漏れ防止は保つ）
    const shifted = [...seq.slice(0, 3), { tag: 'P', text: '有料のはずの段落' }, ...seq.slice(3)];
    assert.equal(boundaryVerdict(shifted, boundary).boundaryBeforeExam, false);

    // 下書きキー（noteDraftId）でも逆引きでき、--boundary-regex が最優先
    writeFileSync(join(dir, 'article.md'), '---\nnoteDraftId: "n6a476ebdfea1"\npaidBoundary: "PDF のダウンロードと使い方"\n---\n');
    assert.ok(findArticleForNote(pdf, 'n6a476ebdfea1'));
    assert.equal(findArticleForNote(pdf, 'nffffffffffff'), null);
    assert.equal(resolvePaidBoundary({ cli: '品質管理', paidBoundary: 'PDF' }), '品質管理');
    assert.equal(resolvePaidBoundary({}), DEFAULT_PAID_BOUNDARY);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('境界は「|」区切りの候補を文字どおりに照合する（regex として実行しない）', () => {
  const re = boundaryHeadingRe('試験問題|予想問題');
  assert.ok(re.test('試験問題 1') && re.test('予想問題') && !re.test('解説 試験問題'));
  assert.ok(boundaryHeadingRe('2. コンクリート工').test('2. コンクリート工の要点'));
  assert.ok(!boundaryHeadingRe('2. コンクリート工').test('2X コンクリート工'));
  assert.ok(!boundaryHeadingRe('.*').test('本文'));
});

test('note-attach-file は境界を原稿の paidBoundary から引き、既定の固定値を直書きしない', () => {
  const src = readFileSync(join(REPO_ROOT, 'scripts/note/note-attach-file.mjs'), 'utf8');
  assert.match(src, /findArticleForNote\(fileAbs, NOTE\)/);
  assert.match(src, /resolvePaidBoundary\(\{ cli: getArg\('--boundary-regex'\) \|\| '', paidBoundary:/);
  assert.match(src, /boundaryVerdict\(seq, BOUNDARY, \{ freeAttachments:/);
  assert.doesNotMatch(src, /getArg\('--boundary-regex'\) \|\| '試験問題/);
});
