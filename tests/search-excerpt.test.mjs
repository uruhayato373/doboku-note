import test from 'node:test';
import assert from 'node:assert/strict';
import { trimExcerpt } from '../src/lib/search/excerpt.ts';

test('前の文の残りの記号から始まる抜粋は、次の語から始める', () => {
  for (const [input, expected] of [
    ['. 盛土の品質をどう確かめるか', '盛土の品質をどう確かめるか'],
    ['。 <mark>労働基準法</mark>. 労働基準法は', '<mark>労働基準法</mark>. 労働基準法は'],
    ['） → <mark>労働基準法</mark>とは', '<mark>労働基準法</mark>とは'],
    ['note） → 労働関係調整法とは', '労働関係調整法とは'],
    ['-7 笠コンクリート工. 笠コンクリートの施工', '笠コンクリート工. 笠コンクリートの施工'],
    ['-5. →令和5年度 Ⅰ-1-7. <mark>工程</mark>管理', '令和5年度 Ⅰ-1-7. <mark>工程</mark>管理'],
  ]) assert.equal(trimExcerpt(input), expected);
});

test('文の頭から始まる抜粋と、開き括弧で始まる抜粋は変えない', () => {
  for (const s of ['盛土の施工（締固め）について', '（1）盛土の施工', '「<mark>盛土</mark>」とは', '3 労働者の安全', '1.5 倍の強度', 'ICT（情報通信技術）の活用']) {
    assert.equal(trimExcerpt(s), s);
  }
});

test('一致した語の印は対のまま残り、全部が記号の抜粋は元のまま返す', () => {
  const out = trimExcerpt('）。 <mark>盛土</mark>の<mark>締固め</mark>');
  assert.equal((out.match(/<mark>/g) ?? []).length, (out.match(/<\/mark>/g) ?? []).length);
  assert.equal(trimExcerpt('。）'), '。）');
  assert.equal(trimExcerpt('。）<mark>）</mark>'), '。）<mark>）</mark>');
});
