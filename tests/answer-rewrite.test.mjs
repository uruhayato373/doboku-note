import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHECK_ITEMS, SAMPLES, countChanges, diffClauses, splitClauses } from '../src/lib/answer-rewrite.mjs';
import { countAnswerChars } from '../src/lib/keiken-charcount.mjs';

const join = (parts, drop) => parts.filter((p) => p.type !== drop).map((p) => p.text).join('');

test('差分から初稿と改稿をそのまま復元できる（改行・記号を含む）', () => {
  const before = 'a<b、かつ c>d！\n\n二段落目。';
  const after = 'a<b、かつ c>e！\n\n二段落目。\n追記？';
  const parts = diffClauses(before, after);
  assert.equal(join(parts, 'added'), before);
  assert.equal(join(parts, 'removed'), after);
  assert.equal(splitClauses(after).join(''), after);
});

test('空欄・同一・全消し', () => {
  assert.deepEqual(diffClauses('', ''), []);
  assert.equal(countChanges(diffClauses('同じ。', '同じ。')), 0);
  assert.equal(countChanges(diffClauses('', '追加。')), 1);
  assert.equal(countChanges(diffClauses('消す。', '')), 1);
  assert.equal(countChanges(diffClauses('A。B。C。', 'A。X。C。Y。')), 2);
});

test('改行だけの違いは字数に数えない', () => {
  assert.equal(countAnswerChars('あい\nう　え'), 4);
});

test('長文（6000字）も比較できる', () => {
  const long = 'あ。'.repeat(3000);
  assert.equal(countChanges(diffClauses(long, `${long}い。`)), 1);
});

test('点検の8観点と、差が出る架空の見本2組', () => {
  assert.deepEqual(CHECK_ITEMS.map((c) => c.label), ['課題', '理由', '対策', '結果', '具体性', '根拠', '因果', '字数']);
  for (const [key, s] of Object.entries(SAMPLES)) assert.ok(countChanges(diffClauses(s.before, s.after)) > 0, key);
  // 経験記述の見本は1級の解答欄の上限（200字）に収まる
  assert.ok(countAnswerChars(SAMPLES.experience.after) <= 200, String(countAnswerChars(SAMPLES.experience.after)));
});
