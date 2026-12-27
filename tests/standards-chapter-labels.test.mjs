import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './lib/load-ts.mjs';

const { isSameAsBook, standardChapterHeading } = await loadTsModule('src/lib/standards-chapter-labels.ts');

test('原本の題名に番号が残る章は、番号を 1 回だけ出す', () => {
  assert.equal(standardChapterHeading({ chapterNumber: 7, chapterLabel: '7．', chapterTitle: '７．設計図書の照査' }), '７．設計図書の照査');
  assert.equal(standardChapterHeading({ chapterNumber: 1, chapterLabel: '9．', chapterTitle: '薬液注入工法' }), '9． 薬液注入工法');
  assert.equal(standardChapterHeading({ chapterNumber: 3, chapterTitle: '無筋・鉄筋コンクリート' }), '第3章 無筋・鉄筋コンクリート');
  // 番号の違う題名（1. の章に「10.」で始まる題名）は両方出す
  assert.equal(standardChapterHeading({ chapterNumber: 1, chapterLabel: '1．', chapterTitle: '10．平成15年度' }), '1． 10．平成15年度');
});

test('編と章の名が同じなのは、章が 1 つで空白・全角の差しか無いときだけ', () => {
  const one = { chapterNumber: 1, chapterLabel: '9．', chapterTitle: '薬液注入工法' };
  assert.equal(isSameAsBook('9．薬液注入工法', [one]), true);
  assert.equal(isSameAsBook('9．薬液注入工法', [one, one]), false);
  assert.equal(isSameAsBook('第1編 着手前', [one]), false);
  assert.equal(isSameAsBook('9．薬液注入工法', []), false);
});
