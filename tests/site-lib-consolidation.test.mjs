/**
 * 外部リンクの rel・旧 /docs URL の解決・FAQ の正規化・旧 slug の探索を lib に寄せた回帰テスト（DN-1365 / DN-1366）。
 */
import { strict as assert } from 'node:assert';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadTsModule } from './lib/load-ts.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

function tsx(code) {
  const cli = join(ROOT, 'node_modules/tsx/dist/cli.mjs');
  return execFileSync(process.execPath, [cli, '-e', code], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

test('ExternalReferences・InlineParts・SpecSheetList は rel を直書きしない', () => {
  for (const f of ['ExternalReferences/ExternalReferences', 'InlineParts/InlineParts', 'SpecSheetList/SpecSheetList']) {
    const src = readFileSync(join(ROOT, `src/components/ui/${f}.tsx`), 'utf8');
    assert.doesNotMatch(src, /noopener|noreferrer/, f);
    assert.match(src, /externalLinkRel/, f);
  }
});

test('resolveHref は rewriteLegacyDocUrls に委ね、旧 /docs/<slug> の # と ? を残し、未知の slug と外部 URL はそのまま', async () => {
  assert.match(readFileSync(join(ROOT, 'src/components/ui/InlineParts/InlineParts.tsx'), 'utf8'), /return rewriteLegacyDocUrls\(url\)/);
  const routes = await loadTsModule('src/lib/content-routes.ts');
  const r = routes.getAllPublicDocRoutes()[0];
  const resolve = routes.rewriteLegacyDocUrls;
  assert.equal(resolve(`/docs/${r.legacySlug}`), r.path);
  assert.equal(resolve(`/docs/${r.legacySlug}#sec-1`), `${r.path}#sec-1`);
  assert.equal(resolve(`/docs/${r.legacySlug}?a=1`), `${r.path}?a=1`);
  assert.equal(resolve('/docs/no-such-slug-xyz#a'), '/docs/no-such-slug-xyz#a');
  assert.equal(resolve('https://note.com/x'), 'https://note.com/x');
  assert.equal(resolve('/exam/foo'), '/exam/foo');
});

test('normalizeFaqs は q/a と question/answer を揃え、空の項目を除く', () => {
  const out = JSON.parse(tsx(`
    import { normalizeFaqs } from './src/lib/doc-faqs.ts';
    process.stdout.write(JSON.stringify({
      mixed: normalizeFaqs([{ q: 'Q1', a: 'A1' }, { question: 'Q2', answer: 'A2' }, { q: ' ', a: 'x' }, { question: 'Q', answer: '' }]),
      none: normalizeFaqs(undefined),
    }));
  `));
  assert.deepEqual(out.mixed, [{ q: 'Q1', a: 'A1' }, { q: 'Q2', a: 'A2' }]);
  assert.deepEqual(out.none, []);
  for (const f of ['src/components/docs/DocPage.tsx', 'src/components/seo/StructuredData.tsx']) {
    assert.doesNotMatch(readFileSync(join(ROOT, f), 'utf8'), /faq\.question|item\.question/, `${f} に正規化の複製が残っている`);
  }
});

test('findLegacySlugForPublicRoute は全公開ルートで索引の並びの最初の記事を返す（線形探索と同じ）', async () => {
  const routes = await loadTsModule('src/lib/content-routes.ts');
  const idx = JSON.parse(readFileSync(join(ROOT, 'src/config/doc-meta-index.json'), 'utf8'));
  const byLegacy = new Map(routes.getAllPublicDocRoutes().map((r) => [r.legacySlug, r]));
  const ordered = Object.keys(idx.docs).map((s) => byLegacy.get(s));
  assert.ok(ordered.length > 1000);
  const firstOf = new Map();
  for (const r of ordered) {
    const k = [r.area, r.category, r.group, r.localSlug].join('|');
    if (!firstOf.has(k)) firstOf.set(k, r.legacySlug);
  }
  const bad = ordered
    .map((r) => [r.path, routes.findLegacySlugForPublicRoute(r.area, r.category, r.group, r.localSlug), firstOf.get([r.area, r.category, r.group, r.localSlug].join('|'))])
    .filter(([, got, want]) => got !== want);
  assert.deepEqual(bad.slice(0, 5), []);
  assert.equal(routes.findLegacySlugForPublicRoute('exam', 'x', 'guide', 'nope'), null);
});
