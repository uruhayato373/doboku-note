import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { notePublishGaps } from '../scripts/lib/note-publication-state.mjs';
import { previewHashes, previewIssue } from '../scripts/lib/note-preview-guard.mjs';

const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const BODY = '架空の見本です。\n\n続きは別の場所にあります。\n';
const HASH = sha(BODY);
const FM = [
  'previewOnly: true',
  'publicationHold: true',
  'notePricing: paid',
  'paidBoundary: "ここから有料"',
];
const doc = (lines, body = BODY) => `---\n${lines.join('\n')}\n---\n${body}`;

test('通常記事は何もしない', () => {
  assert.equal(previewIssue('---\ntitle: 架空\n---\n本文\n', undefined), null);
});

test('未登録のpreviewOnly: trueは検知する', () => {
  assert.equal(typeof previewIssue(doc(FM), undefined), 'string');
  assert.equal(previewIssue(doc(['previewOnly: false']), undefined), null);
});

test('登録済みで一致すればnull(CRLFも許容)', () => {
  assert.equal(previewIssue(doc(FM), HASH), null);
  assert.equal(previewIssue(doc(FM).replace(/\n/g, '\r\n'), HASH), null);
});

test('本文の変化は末尾空白でも検知する', () => {
  assert.equal(typeof previewIssue(doc(FM, BODY + ' '), HASH), 'string');
  assert.equal(typeof previewIssue(doc(FM, BODY + '\n'), HASH), 'string');
});

test('必須フラグ欠落や公開ID・URLの存在は検知する', () => {
  for (let i = 0; i < FM.length; i++) {
    assert.equal(typeof previewIssue(doc(FM.filter((_, j) => j !== i)), HASH), 'string');
  }
  assert.equal(typeof previewIssue(doc([...FM, 'noteId: n0000']), HASH), 'string');
  assert.equal(typeof previewIssue(doc([...FM, 'noteUrl: https://example.invalid/n/n0000']), HASH), 'string');
});

test('frontmatter削除・壊れたYAMLはfail closed', () => {
  assert.equal(typeof previewIssue(BODY, HASH), 'string');
  assert.equal(typeof previewIssue(`---\npreviewOnly: [true\n---\n${BODY}`, HASH), 'string');
});

test('メッセージに本文・ハッシュを含めない', () => {
  const msg = previewIssue(doc(FM, '改変された本文\n'), HASH);
  assert.match(msg, /無料見本/);
  assert.match(msg, /有料本文は非公開保管/);
  assert.ok(!msg.includes(HASH) && !msg.includes('改変'));
});

test('登録済みの見本は公開準備未完了とし、有料部分の混入を止める', () => {
  assert.ok(previewHashes.size >= 4);
  for (const [path, hash] of previewHashes) {
    const src = readFileSync(resolve(REPO_ROOT, path), 'utf8');
    assert.equal(previewIssue(src, hash), null, path);
    assert.match(previewIssue(src + '別の演習', hash), /無料見本/);
    assert.match(previewIssue(src.replace('publicationHold: true', 'publicationHold: false'), hash), /無料見本/);
  }
  const gaps = notePublishGaps({ data: { previewOnly: true }, body: BODY, isPaid: true }, {});
  assert.ok(gaps.some(g => g.includes('無料見本')));
});
