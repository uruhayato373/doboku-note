#!/usr/bin/env node
/**
 * 公開中の記事が、非公開の記事へリンクしていないかを調べる（DN-1539）。
 *
 * check-links は「記事のファイルがあるか」と「/practice/・/exam/ の URL が公開 URL の表にあるか」を見る。
 * /docs/<slug>・<RelatedKeywords>・/laws/<id> は非公開の記事を指しても通るので、ここで止める。
 * /exam/<資格>/<群>/<名> は check-links の BROKEN_ROUTE が受け持つ。
 *
 * Usage: node scripts/checks/check-unpublished-links.mjs [--content <content/site の場所>] [--categories <categories.json>]
 * 終了コード: 0=指摘なし / 1=非公開あてのリンクあり / 2=検査不成立（公開記事かリンクが 0 件）
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildKeywordHref } from '../../src/lib/keyword-href.mjs';
import { REPO_ROOT, SITE_CONTENT_ROOT } from '../lib/repository-paths.mjs';
import { siteSlugFromRel } from '../../src/lib/site-slug.mjs';

const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : def;
};
const contentRoot = arg('--content', SITE_CONTENT_ROOT);
const categories = JSON.parse(readFileSync(arg('--categories', join(REPO_ROOT, 'src/config/categories.json')), 'utf8'));
const categorySlugs = categories.map((c) => c.slug);

const articles = (existsSync(contentRoot) ? readdirSync(contentRoot, { recursive: true }) : [])
  .map(String)
  .filter((rel) => rel.endsWith('article.mdx'))
  .map((rel) => {
    const text = readFileSync(join(contentRoot, rel), 'utf8');
    const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
    return {
      rel,
      text,
      category: rel.split(/[\\/]/)[0],
      slug: siteSlugFromRel(rel),
      published: /^published:\s*true\s*$/m.test(frontmatter),
    };
  });

// 非公開の記事を指し得る書き方（/docs と、実務・法令の公開 URL）
const hidden = new Map();
for (const a of articles.filter((x) => !x.published)) {
  hidden.set(`/docs/${a.slug}`, a.rel);
  const area = categories.find((c) => c.slug === a.category)?.area;
  if (area === 'practice' || area === 'laws') {
    const local = a.slug.startsWith(`${a.category}-`) ? a.slug.slice(a.category.length + 1) : a.slug;
    hidden.set(`/${area}/${local}`, a.rel);
  }
}

const published = articles.filter((a) => a.published);
const findings = [];
let checked = 0;
for (const a of published) {
  const hrefs = [
    ...a.text.matchAll(/\]\((?:https?:\/\/(?:www\.)?doboku-note\.com)?(\/[^)\s]*)\)/g),
    ...a.text.matchAll(/\bhref=["'](\/[^"']*)["']/g),
  ].map((m) => m[1]);
  for (const block of a.text.match(/<RelatedKeywords\b[\s\S]*?\/>/g) ?? []) {
    for (const m of block.matchAll(/\bslug\s*:\s*["']([^"']+)["']/g)) hrefs.push(buildKeywordHref(m[1], categorySlugs));
  }
  for (const href of hrefs) {
    checked++;
    const target = hidden.get(href.split(/[?#]/)[0].replace(/(.)\/$/, '$1'));
    if (target) findings.push(`${a.rel}: ${href} → 非公開の ${target}`);
  }
}

console.log(`公開記事 ${published.length} 本・非公開 ${articles.length - published.length} 本・内部リンク ${checked} 件を検査`);
if (published.length === 0 || checked === 0) {
  console.error('検査不成立: 公開記事かリンクが 0 件');
  process.exit(2);
}
if (findings.length > 0) {
  console.error(`非公開の記事へのリンク ${findings.length} 件:\n${findings.join('\n')}`);
  process.exit(1);
}
console.log('非公開の記事へのリンクはありません');
