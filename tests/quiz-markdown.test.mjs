import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripMarkdown } from '../scripts/lib/quiz-markdown.mjs';

test('数式の不等号の後ろの本文を消さない', () => {
  assert.equal(stripMarkdown('管断面積（$A_1 < A_2$）と管径（$D_1 < D_2$）とする。<br/>図の > 印'), '管断面積（A_1 < A_2）と管径（D_1 < D_2）とする。 図の > 印');
});

test('タグは消し、文字参照は文字に戻す', () => {
  assert.equal(stripMarkdown('$D_1$&#65292;又は<ArticleImage src="/posts/x.png" alt="a" />**太字** &lt;5'), 'D_1，又は 太字 <5');
});
