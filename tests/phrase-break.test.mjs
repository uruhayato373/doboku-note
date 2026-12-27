// 狭いタイルの名前を語の途中で折らない区切り（2026-12-21・資格トップ「学習を始める」の 3 列）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { phraseSegments } from '../src/lib/phrase-break.ts';

test('1 文字の語は前の語へつなぎ、「受験ガ／イド」「科目別過／去問」のように折らない', () => {
  assert.deepEqual(phraseSegments('科目別過去問'), ['科目別', '過去問']);
  assert.deepEqual(phraseSegments('受験ガイド'), ['受験', 'ガイド']);
  assert.deepEqual(phraseSegments('科目別対策'), ['科目別', '対策']);
  assert.deepEqual(phraseSegments('過去問'), ['過去問']);
  assert.ok(!phraseSegments('令和3〜7年度').some((part) => part.endsWith('〜')), '年度の範囲を「〜」の後ろで折らない');
  assert.equal(phraseSegments('建設部門の論文').join(''), '建設部門の論文');
});

test('学習を始めるのタイルは区切りの間だけで折り返す（keep-all と <wbr>）', () => {
  const src = readFileSync(new URL('../src/components/category/CategoryJumpNav.tsx', import.meta.url), 'utf8');
  assert.match(src, /\[word-break:keep-all\]/);
  assert.match(src, /phrases\(/);
  assert.match(src, /<wbr \/>/);
  assert.match(src, /data-cta-label="category-jump-nav"/);
});
