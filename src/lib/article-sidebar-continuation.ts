import type { DocMeta } from './docs';
import { articleSidebarPlan, articleSidebarGroupCount, type ArticleSidebarInput } from './article-sidebar-plan';
import { categoryNavLinkedSlugs } from './category-nav-plan';
import { PILLARS } from './pillar-nav';
import { discoveryGroups } from './sidebar-discovery';
import { rankRelated } from './related-score';
import { getPopularDocs } from './popular';
import { getRelatedTools } from './tools';
import { getPublicDocPath } from './content-routes';
import { classifyDoc } from './doc-classifier';
import { findYearRelatives } from './exam-year-nav.mjs';
import { relatedTextbookSlugs } from './related-textbooks';
import { isCivilConstructionCategory } from './qualification-names';
import { createCardPicker, withRailAdSense, type RailGroup, type RailLink, type RailSource as Source } from './rail-continuation';

export type { RailGroup } from './rail-continuation';

/** 下に続く組の上限。AdSense を置く 1 組目と 3 組目までで止め、その下は追従ブロック（目次＋AdSense）へ渡す（DN-1431） */
const MAX_CARD_GROUPS = 3;
const EXAM_GROUPS = ['primary', 'secondary', 'pastExam'];

/**
 * 上の束の行き先を除き、1 組 3 件（最後の組だけ 2 件）で下に続く束を作る。
 * 前後の年度→教科書→同じ分野・科目→ツール→関連記事（上位 12 件）→人気の順に巡り、同じ種類を続けず、同じ記事を 2 回出さない。
 * 新着・テーマの組は置かず、人気は足りないときだけ補う（2026-11-16〜12-12 の右の欄の回遊カードは表示 231,650・クリック 136。DN-1431）。
 * 組の数は高さの見積もり（上限）と回遊の候補（実数）の小さいほう。
 * 組は上詰めで並べ、転職バナーは置かず 1 組おきに AdSense を置く（withRailAdSense・RAIL_AFFILIATE_MAX）。
 */
export function articleSidebarContinuation(
  input: ArticleSidebarInput,
  current: DocMeta,
  pool: DocMeta[],
  bodyLength: number,
): RailGroup[] {
  const count = Math.min(MAX_CARD_GROUPS, articleSidebarGroupCount(bodyLength, input.headings.filter(h => h.level === 2).length, input.docGroup));
  if (!count) return withRailAdSense([]);
  const upper = articleSidebarPlan(input);
  const used = new Set([current.slug]);
  if (upper.some(card => card.kind === 'category') && input.category) {
    categoryNavLinkedSlugs({ variant: 'sidebar', category: input.category, currentSlug: input.slugStr, docGroup: input.docGroup, categoryArticles: input.categoryArticles }).forEach(slug => used.add(slug));
  }
  if (upper.some(card => card.kind === 'pillar')) PILLARS.forEach(p => used.add(`pe-comprehensive-management-${p.slug}`));
  const usedHrefs = new Set([...used].map(getPublicDocPath));
  if (upper.some(card => card.kind === 'tools') && input.category) getRelatedTools(input.category, input.slugStr).forEach(tool => usedHrefs.add(tool.href));
  const eligible = pool.filter(doc => doc.published !== false && !doc.hideFromCategory && !doc.tags?.includes('模範論文'));
  const categoryDocs = eligible.filter(doc => doc.category === input.category);
  const bySlug = new Map(eligible.map(doc => [doc.slug, doc]));
  const docLinks = (docs: DocMeta[]): RailLink[] => docs.map(doc => ({ href: getPublicDocPath(doc.slug), title: doc.shortTitle || doc.title, doc }));
  const slugLinks = (slugs: string[]) => docLinks(slugs.flatMap(slug => { const doc = bySlug.get(slug); return doc ? [doc] : []; }));
  const isExam = EXAM_GROUPS.includes(input.docGroup);
  const related: Source = { label: 'rail-related', title: '関連記事', links: docLinks(rankRelated(current, eligible, 12, used)) };
  const examYears: Source = {
    label: 'rail-exam-years', title: '同じ試験の前後の年度・同じ年度',
    links: isExam ? slugLinks(findYearRelatives(current.slug, categoryDocs.filter(doc => EXAM_GROUPS.includes(classifyDoc(doc))).map(doc => doc.slug))) : [],
  };
  const textbooks: Source = {
    label: 'rail-textbooks', title: 'この試験で扱われた教科書',
    links: isCivilConstructionCategory(input.category) && ['primary', 'secondary'].includes(input.docGroup) ? slugLinks(relatedTextbookSlugs(current, categoryDocs)) : [],
  };
  const discovery: Source = { label: 'rail-discovery', title: '同じ分野・科目・年度', links: docLinks(input.category ? discoveryGroups(input.category, input.slugStr, categoryDocs).flatMap(group => group.docs) : []) };
  const popular: Source = { label: 'rail-popular', title: '同じ資格のよく読まれている記事', links: docLinks(getPopularDocs(categoryDocs.filter(doc => !used.has(doc.slug)), 4 * MAX_CARD_GROUPS).map(item => item.doc)) };
  const tools: Source = { label: 'rail-tools', title: '無料ツールで確認する', links: input.category ? getRelatedTools(input.category, input.slugStr).map(tool => ({ href: tool.href, title: tool.title })) : [] };
  const others = isExam ? [examYears, textbooks, discovery, tools, related, popular] : [discovery, tools, related, popular];

  const nextCard = createCardPicker({ others, usedHrefs });

  const groups: RailGroup[] = [];
  for (let index = 0; index < count; index++) {
    const card = nextCard(index);
    // 上詰めなので、カードの無い組は作らない（広告が続く）
    if (card) groups.push({ slot: `article-rail-group-${index + 1}`, card });
  }
  return withRailAdSense(groups);
}

