/**
 * 基準類の逐語ページ（/standards/{agency}/{document}/part-NN）は 2026-10-26 に公開をやめた。
 * 旧 URL は public/_redirects が章・節・文書ページへ転送するが、サイトの本文から転送を経由させない。
 * 行き先は scripts/lib/standards-part-targets.mjs（_redirects と同じ答え）で書く。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { listFiles } from '../scripts/lib/fs-walk.mjs';
import { REPO_ROOT, SITE_CONTENT_ROOT } from '../scripts/lib/repository-paths.mjs';
import {
  PART_URL,
  isGeneratedPartRule,
  legacyStandardsRedirectRules,
  loadStandardsLibrary,
  standardPartRedirectRules,
  standardPartTarget,
} from '../scripts/lib/standards-part-targets.mjs';

test('content/site の本文（MDX・章記事）に逐語ページへのリンクが無い', () => {
  const files = listFiles(SITE_CONTENT_ROOT, {
    ext: ['.mdx', '.md'],
    // standards-library は逐語の文字起こしそのもの（エージェントの照合用・公開しない）
    skipDir: (path, name) => name === 'img' || name.startsWith('.') || name === 'standards-library',
  });
  assert.ok(files.length > 1000, `検査した本文が ${files.length} 件しかない（走査先の誤り）`);
  const found = files
    .filter((file) => PART_URL.test(readFileSync(file, 'utf8')))
    .map((file) => relative(REPO_ROOT, file).split('\\').join('/'));
  assert.deepEqual(found, [], `逐語ページへのリンクは章・節・文書ページへ書き換える（standards-part-targets.mjs）:\n${found.join('\n')}`);
});

test('src/ に逐語ページのルートが無い', () => {
  const routes = listFiles(join(REPO_ROOT, 'src', 'app', 'standards'), { ext: '.tsx' })
    .map((file) => relative(REPO_ROOT, file).split('\\').join('/'))
    .filter((path) => path.includes('[part]'));
  // [part] は章（編-章）と節（編-章-節）のページ。part-NN の逐語ページではない
  assert.deepEqual(routes, ['src/app/standards/[agency]/[document]/[part]/page.tsx']);
  const source = readFileSync(join(REPO_ROOT, routes[0]), 'utf8');
  assert.doesNotMatch(source, /part-\d/u);
  assert.ok(source.includes('\\d+-\\d+'), '[part] が章・節の番号の形だけを受けていない');
});

test('全分冊の旧 URL が _redirects の静的ルールで 1 件ずつ転送される', () => {
  const library = loadStandardsLibrary();
  const rules = standardPartRedirectRules(library);
  const lines = new Set(readFileSync(join(REPO_ROOT, 'public', '_redirects'), 'utf8').split(/\r?\n/).map((line) => line.trim()));
  const partCount = library.reduce((sum, document) => sum + document.parts.length, 0);
  assert.ok(partCount > 200, `分冊が ${partCount} 件しかない（台帳の読み誤り）`);
  assert.equal(rules.length, partCount);
  for (const rule of rules) assert.ok(lines.has(rule), `_redirects に無い: ${rule}`);
  // 動的ルール（splat・placeholder）でまとめない（書き漏らしが黙って文書ページへ流れる）
  // 例外は旧 /chapters/<章> の転送だけ（legacyStandardsRedirectRules が決める。ほかの動的ルールは置かない）
  const legacy = legacyStandardsRedirectRules();
  const dynamic = [...lines].filter((line) => line.startsWith('/standards/') && !/\/chapters\/\* /.test(line) && /[*:]/.test(line.split(/\s+/)[0] ?? ''));
  assert.deepEqual(dynamic.sort(), [...legacy.dynamicRules].sort());
  for (const rule of legacy.staticRules) assert.ok(lines.has(rule), `_redirects に無い（旧章・節 URL）: ${rule}`);
  assert.ok(isGeneratedPartRule('/standards/:agency/:document/part-* /standards/:agency/:document 301'));
});

test('行き先の型: ページを含む章、節ページに分けた章は節、台帳に無い分冊は null', () => {
  const library = [{
    agencyId: 'a', documentId: 'd', parts: [{ slug: 'part-01', firstPage: 1, lastPage: 50 }],
    chapters: [
      { chapterId: '1-1', firstPage: 5, lastPage: 20, sections: [] },
      { chapterId: '3-2', firstPage: 21, lastPage: 60, splitBySection: true, sections: [{ number: 4, firstPage: 30, lastPage: 40 }] },
    ],
  }];
  assert.equal(standardPartTarget(library, 'a', 'd', 'part-01'), '/standards/a/d');
  assert.equal(standardPartTarget(library, 'a', 'd', 'part-01', 10), '/standards/a/d/1-1');
  assert.equal(standardPartTarget(library, 'a', 'd', 'part-01', 33), '/standards/a/d/3-2-4');
  assert.equal(standardPartTarget(library, 'a', 'd', 'part-01', 25), '/standards/a/d/3-2');
  assert.equal(standardPartTarget(library, 'a', 'd', 'part-09', 10), null);
});
