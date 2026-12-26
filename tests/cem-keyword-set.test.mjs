// 総監キーワード集の版の年と全文記事の slug は src/config/cem-keyword-set.mjs だけが持つ（DN-1463）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { CEM_KEYWORD_SET } from '../src/config/cem-keyword-set.mjs';
import { publicPathFromSlug } from '../scripts/lib/url-normalization.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const read = (path) => readFileSync(`${REPO_ROOT}/${path}`, 'utf8');

test('全文記事があり、題名の版の年と一致する', () => {
  const dir = CEM_KEYWORD_SET.articleSlug.replace('pe-comprehensive-management-', '');
  const article = read(`content/site/pe-comprehensive-management/${dir}/article.mdx`);
  assert.match(article, new RegExp(`^title: .*キーワード集 ${CEM_KEYWORD_SET.year}`, 'm'));
  assert.equal(publicPathFromSlug(CEM_KEYWORD_SET.articleSlug), `/exam/pe-comprehensive-management/guide/${dir}`);
});

test('版を出す画面と生成物に、版の年と slug を手で書かない', () => {
  const files = [
    'src/components/seo/StructuredData.tsx',
    'src/components/category/CategoryViews.tsx',
    'src/app/sitemap-keywords/page.tsx',
    'scripts/build/build-llms-txt.mjs',
    'scripts/build/build-frequent-topics.mjs',
    'scripts/quality-cycle/cem/quality-cycle.mjs',
  ];
  for (const file of files) {
    const source = read(file);
    assert.match(source, /CEM_KEYWORD_SET/, file);
    assert.doesNotMatch(source, /キーワード集 ?20\d\d|management-keyword-20\d\d|1411203_000\d\d/, file);
  }
});
