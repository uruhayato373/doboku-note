// 原稿だけを直して配布 PDF が古いまま残る事故（DN-1545）を、文の単位の照合で見つける。
import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyPdfDiff, missingInPdf, newlyMissing, pdfSentences, sentenceMark } from '../scripts/lib/note-pdf-text.mjs';

const MD = '# 題名の見出しです\n\n橋梁は**道路橋示方書（令和7年改定）**の性能照査を満たす。次に【〇〇】mの盛土を段階的に施工する。\n';
const PDF = '題名の見出しです\n橋梁は道路橋示方書（令和7年改\n定）の性能照査を満たす。次に〇〇mの盛土を段階的に\n施工する。';

test('折り返し・太字・空欄の書き方の違いは差にしない', () => {
  assert.deepEqual(missingInPdf(MD, PDF), []);
});

test('原稿で年を直し PDF が前の年のままなら、その文だけを出す', () => {
  const missing = missingInPdf(MD, PDF.replace('令和7年', '令和2年'));
  assert.equal(missing.length, 1);
  assert.match(missing[0], /令和7年改定/);
});

test('空の PDF は一致にならない', () => {
  assert.equal(missingInPdf(MD, '').length, pdfSentences(MD).length);
  assert.ok(pdfSentences(MD).length >= 3);
});

test('既知の差は隠し、同じ記事の新しい差は出す', () => {
  const known = [sentenceMark('前からある差の文です')];
  assert.deepEqual(newlyMissing(['前からある差の文です', '今回直した文です'], known), ['今回直した文です']);
});

test('記入欄マーカーと文字参照は文として数えない', () => {
  assert.deepEqual(pdfSentences('[[記入欄:12]]\n\n荷重が A < B となる条件を確かめる。\n'), ['荷重がA<Bとなる条件を確かめる']);
});

test('古い PDF は、確かめた誤り・数値の差・題名だけ・言い回しに分ける', () => {
  const errors = [{ id: 'x', text: '固定で出題される（例: 品質×環境対策）' }];
  const kind = (pdfText, missing, title) => classifyPdfDiff({ pdfText, missing, title, errors }).kind;
  assert.equal(kind('管理項目が固定で出題される(例:品質×環境対策)', []), 'error');
  assert.equal(kind('道路橋示方書令和2年改定', ['道路橋示方書令和7年改定']), 'number');
  assert.equal(kind('答案', ['1級土木の完成答案集'], '1級土木の完成答案集'), 'cover');
  assert.equal(kind('採点者が見る点です', ['自己点検で見る点です']), 'wording');
  assert.equal(kind('同じ', []), 'same');
  assert.equal(kind('2級土木の完成答案集', [], '1級土木の完成答案集'), 'grade');
});
