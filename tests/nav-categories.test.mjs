// ヘッダー・フッター・検索の資格の並びと、過去問の番号リンクの全画面広告の除外（DN-1549）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { loadTsModule } from './lib/load-ts.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const read = (path) => readFileSync(`${REPO_ROOT}/${path}`, 'utf8');

test('ナビの一覧は order 順で、「資格を問わない実務・法令」の区切りの下に資格が無い', async () => {
  const { getVisibleCategories } = await loadTsModule('src/lib/categories.ts');
  const list = getVisibleCategories();
  assert.ok(list.every((c) => c.visible !== false));
  assert.deepEqual(list.map((c) => c.order), list.map((c) => c.order).toSorted((a, b) => a - b));
  const boundary = list.findIndex((c) => c.variant === 'general');
  assert.ok(boundary > 0);
  const below = list.slice(boundary).filter((c) => c.variant === 'civil' || c.variant === 'pe');
  assert.deepEqual(below.map((c) => c.slug), []);
});

test('ヘッダー・フッター・検索は同じ一覧を使う', () => {
  for (const file of [
    'src/components/layout/Header.tsx',
    'src/components/layout/Footer.tsx',
    'src/components/search/SearchFilters.tsx',
    'src/app/search/SearchPageClient.tsx',
  ]) {
    assert.match(read(file), /getVisibleCategories\(\)/, file);
  }
});

test('右欄・冒頭・追従バーの番号リンクは同じ除外属性を持つ', () => {
  // 冒頭と追従バーは QuestionChips、右欄は ExamQuestionNav
  for (const file of ['src/components/docs/QuestionChips.tsx', 'src/components/ui/ExamQuestionNav/ExamQuestionNav.tsx']) {
    const source = read(file);
    const numberLinks = source.match(/<(a|Link)\s[^>]*?href=\{`#\$\{[^]*?>/g) ?? [];
    assert.ok(numberLinks.length > 0, file);
    for (const link of numberLinks) assert.match(link, /\{\.\.\.operationLinkProps\(\)\}/, file);
  }
});
