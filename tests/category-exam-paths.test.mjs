import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { parse } from 'node-html-parser';
import { buildSync } from 'esbuild';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

test('共通の資格トップで学習メニューの行先と公開過去問の全年度が一致する', () => {
  const source = `
    import React from 'react';
    import { renderToStaticMarkup } from 'react-dom/server';
    import { ConcreteView } from '@/components/category/CategoryViews';
    import { groupDocs } from '@/lib/category-groups';
    import { getPublicDocPath } from '@/lib/content-routes';
    import categories from '@/config/categories.json';
    import index from '@/config/doc-meta-index.json';
    const result = categories.filter(c => c.layout?.view === 'concrete').map(c => {
      const docs = Object.entries(index.docs).filter(([, d]) => d.published && d.category === c.slug).map(([slug,d]) => ({ ...d, slug }));
      const groups = groupDocs(docs, c.slug);
      const html = renderToStaticMarkup(<ConcreteView groups={groups}/>);
      const exams = docs.filter(d => ['past-exam','primary','secondary'].includes(d.group)).map(d => ({
        path: getPublicDocPath(d.slug), section: d.group === 'past-exam' ? 'pastExam' : d.group
      }));
      return { slug:c.slug, html, exams, jumps:c.layout.jumps };
    });
    process.stdout.write(JSON.stringify(result));
  `;
  const { outputFiles } = buildSync({ stdin: { contents: source, loader: 'tsx', resolveDir: REPO_ROOT },
    bundle: true, platform: 'node', format: 'cjs', packages: 'external', alias: { 'server-only': './node_modules/server-only/empty.js' }, write: false });
  const pages = JSON.parse(execFileSync(process.execPath, ['-'], { input: outputFiles[0].text, cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
  assert.ok(pages.find(p => p.slug === 'surveyor')?.exams.filter(e => e.section === 'pastExam').length >= 5);
  for (const page of pages) {
    const root = parse(page.html);
    for (const { href } of page.jumps ?? []) {
      if (href.startsWith('#')) assert.equal(root.querySelectorAll(href).length, 1, page.slug + href);
    }
    for (const { path, section } of page.exams) {
      assert.equal(root.querySelectorAll('#sec-' + section + ' a[href="' + path + '"]').length, 1, path);
    }
  }
});
