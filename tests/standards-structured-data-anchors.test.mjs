// DN-1550: 基準書の構造化データの url のアンカーは本文の見出しの id に実在し、同じ節の終了ページは
// 章ページと節ページで一致する。全文書の全章で確かめる（本文はサイトと同じ rehype で id を付ける）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const script = `
  import { existsSync, readdirSync, readFileSync } from 'node:fs';
  import { compile } from '@mdx-js/mdx';
  import remarkGfm from 'remark-gfm';
  import { buildStandardChapterStructuredData, buildStandardSectionStructuredData } from './src/lib/standards-structured-data.ts';
  import { readStandardPresentation } from './src/lib/standards-presentation.ts';
  import { rehypeStandardHeadingIds } from './src/lib/standards-heading-ids.mjs';
  import { sectionPageMarkdown, splitChapterBySection, standardSectionPageRange } from './src/lib/standards-section-split.mjs';

  const ROOT = 'content/site/standards-articles';
  const catalog = JSON.parse(readFileSync('content/site/standards-library/catalog.json', 'utf8')).documents;
  async function bodyIds(markdown, chapterId) {
    const ids = new Set();
    const collect = () => (tree) => {
      const visit = (node) => { if (node.properties?.id) ids.add(node.properties.id); (node.children ?? []).forEach(visit); };
      visit(tree);
    };
    await compile(markdown, { remarkPlugins: [remarkGfm], rehypePlugins: [[rehypeStandardHeadingIds, { chapterId }], collect] });
    return ids;
  }
  const out = { chapters: 0, urls: 0, sectionPages: 0, missing: [], pageMismatch: [] };
  for (const agencyId of readdirSync(ROOT)) {
    for (const document of catalog.filter((d) => d.agencyId === agencyId)) {
      const root = ROOT + '/' + agencyId + '/' + document.documentId;
      if (!existsSync(root + '/manifest.json')) continue;
      for (const chapter of JSON.parse(readFileSync(root + '/manifest.json', 'utf8')).chapters) {
        out.chapters++;
        const markdown = readStandardPresentation(root, chapter)?.markdown ?? readFileSync(root + '/' + chapter.file, 'utf8');
        const graph = buildStandardChapterStructuredData(document, chapter)['@graph'];
        const split = chapter.splitBySection ? splitChapterBySection(markdown) : null;
        const chapterIds = await bodyIds(split ? split.preamble.join('\\n') : markdown, chapter.chapterId);
        const sectionIds = new Map();
        for (const [index, section] of (split ? chapter.sections : []).entries()) {
          out.sectionPages++;
          const lines = split.sections.find((s) => s.number === section.number).lines;
          const page = buildStandardSectionStructuredData(document, chapter, section, standardSectionPageRange(chapter, index))['@graph'].find((n) => n['@type'] === 'CreativeWork');
          sectionIds.set(page.url, await bodyIds(sectionPageMarkdown(lines), chapter.chapterId));
          const same = graph.find((n) => n['@id'] === page['@id']);
          if (same.pageEnd !== page.pageEnd || same.pageStart !== page.pageStart) out.pageMismatch.push(page['@id']);
        }
        for (const node of graph) {
          if (node['@type'] !== 'CreativeWork' || !node.url.includes('#')) continue;
          out.urls++;
          const [page, anchor] = node.url.split('#');
          if (!(sectionIds.get(page) ?? chapterIds).has(anchor)) out.missing.push(node.url);
        }
      }
    }
  }
  console.log(JSON.stringify({ ...out, missing: out.missing.slice(0, 20), missingCount: out.missing.length }));
`;

test('構造化データのアンカーは本文の id に実在し、同じ節の終了ページは章と節で一致する', (t) => {
  const out = JSON.parse(execFileSync(process.execPath, ['--conditions', 'react-server', '--import', 'tsx', '--input-type=module', '-e', script], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
  t.diagnostic(`章 ${out.chapters}・アンカー付き url ${out.urls}・節ページ ${out.sectionPages} を検査`);
  assert.ok(out.chapters > 0 && out.urls > 0 && out.sectionPages > 0, '検査対象が無い');
  assert.deepEqual(out.missing, [], `本文に無いアンカー ${out.missingCount} 件`);
  assert.deepEqual(out.pageMismatch, []);
});
