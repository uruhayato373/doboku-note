import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { extractHeadings } from '../src/lib/heading-id.mjs';

// 検索結果に出ている節つき URL（GSC 2026-11-24〜12-21 の 518 件）のうち、見出しの改名で切れていた 5 件。
// 見出しを書き直しても、この ID の受け皿は残す（ハッシュはサーバーで転送できない）。
const LEGACY = {
  'civil-practice/service-commencement': '供用開始とは何か',
  'pavement/guide-difficulty': '合格基準と配点は公表されていない',
  'pe-first-stage/guide-r08-answers': 'このページで公開する内容と更新の予定',
  'pe-first-stage/guide-water-supply-subject': '上下水道部門の過去問一覧平成23令和7年度・全16回',
  'surveyor/guide-overview': '令和8年度の日程と受験手数料',
};
for (const [slug, id] of Object.entries(LEGACY)) {
  test(`${slug} の旧 ID は 1 つだけある`, () => {
    const body = readFileSync(new URL(`../content/site/${slug}/article.mdx`, import.meta.url), 'utf8');
    const anchors = body.split(`<span id="${id}"`).length - 1;
    const headings = extractHeadings(body).filter((h) => h.id === id).length;
    assert.equal(anchors + headings, 1);
  });
}

test('記事の H1 は ID を持たない（題名と同じ H2 と重複させない）', () => {
  const src = readFileSync(new URL('../src/components/ui/ArticleHeader/ArticleHeader.tsx', import.meta.url), 'utf8');
  assert.match(src, /<h1\s/);
  assert.doesNotMatch(src.slice(src.indexOf('<h1')).split('>')[0], /\bid=/);
});
