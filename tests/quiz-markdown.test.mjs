import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderQuizMarkdown, stripMarkdown } from '../scripts/lib/quiz-markdown.mjs';

test('数式の不等号の後ろの本文を消さない', () => {
  assert.equal(stripMarkdown('管断面積（$A_1 < A_2$）と管径（$D_1 < D_2$）とする。<br/>図の > 印'), '管断面積（A_1 < A_2）と管径（D_1 < D_2）とする。 図の > 印');
});

test('タグは消し、文字参照は文字に戻す', () => {
  assert.equal(stripMarkdown('$D_1$&#65292;又は<ArticleImage src="/posts/x.png" alt="a" />**太字** &lt;5'), 'D_1，又は 太字 <5');
});

test('1級土木の解説: 試験のポイント・リンク・数式・図を文字のまま出さない', async () => {
  const { richFields } = await import('../scripts/build/build-quiz-data.mjs');
  const r = richFields('$R$ を使う（[国交省版 1-3](/standards/mlit/common/1-3)）。 <ExamPoint>取り違え</ExamPoint>');
  assert.equal(r.text, 'R を使う（国交省版 1-3）。 試験のポイント: 取り違え');
  assert.match(r.html, /target="_blank" rel="noopener" href="\/standards\/mlit\/common\/1-3"/);
  assert.match(r.html, /<strong>試験のポイント<\/strong> 取り違え/);
  assert.doesNotMatch(r.html, /ExamPoint|\$/);
  assert.match(richFields('図 <img src="/posts/a.svg" width={500} />').html, /width="500"/);
  assert.deepEqual(richFields('そのままの文'), { text: 'そのままの文' });
});

test('記事に枠つきで書いた空欄（［ア］・［　］）も、演習では空白で書いた空欄と同じ枠になる', () => {
  const html = renderQuizMarkdown('次の記述の、［　］に入る語句はどれか。\n\n標準化は［ア］である。', { blanks: true });
  assert.match(html, /の、<span class="quiz-blank">\u3000<\/span>に入る/);
  assert.match(html, /は<span class="quiz-blank">ア<\/span>である/);
  assert.doesNotMatch(html, /［/);
  assert.match(renderQuizMarkdown('［ア］である。'), /［ア］/, '問題文以外（解説など）では変えない');
});

test('印を抜いた跡の空白・かぎ括弧の隣・閉じ忘れでも、太字の記号を文字のまま出さない', () => {
  assert.equal(renderQuizMarkdown('**記述は誤り **'), '<p><strong>記述は誤り</strong></p>');
  assert.equal(renderQuizMarkdown('正しくは**「5 cm」**である'), '<p>正しくは<strong>「5 cm」</strong>である</p>');
  assert.equal(renderQuizMarkdown('**所有者の負担で、誤り'), '<p>所有者の負担で、誤り</p>');
  assert.equal(renderQuizMarkdown('**太字**と**太字**'), '<p><strong>太字</strong>と<strong>太字</strong></p>');
});
