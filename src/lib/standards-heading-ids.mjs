/**
 * 基準書の章・節ページの見出し ID（アンカー）。番号だけの英数字にする（2026-12-03・URL を番号の形にそろえた）。
 *   節「第6節 一般舗装工」（章 3-2）→ #3-2-6
 *   条「3-2-6-3 アスファルト舗装の材料」→ #3-2-6-3（特記仕様書の「特仕3-2-6-15」も #3-2-6-15）
 * それ以外の見出し（項など）は今までどおり generateHeadingId。
 * 旧 ID（日本語を含む #3-2-6-3-アスファルト舗装の材料）への外部リンクが着地できるよう、
 * rehypeStandardHeadingIds は見出しの前に旧 ID の空のアンカーを残す（ハッシュはサーバーで転送できない）。
 * ページ生成（rehype）・目次（extractHeadings の後処理）・リンク（条文リンク・目次・構造化データ）が同じ規則を使う。
 */
import { generateHeadingId } from './heading-id.mjs';

const SECTION_RE = /^第(\d+)節(?:\s|$)/u;
const ARTICLE_RE = /^(?:特仕)?(\d+-\d+-\d+-\d+)(?:\s|$)/u;

/** 番号の ID。番号の見出しでなければ null */
export function standardHeadingId(text, chapterId) {
  const trimmed = String(text).trim();
  const article = ARTICLE_RE.exec(trimmed);
  if (article) return article[1];
  const section = SECTION_RE.exec(trimmed);
  if (section && chapterId) return `${chapterId}-${section[1]}`;
  return null;
}

/** 節の見出しの ID（#3-2-6） */
export const standardSectionAnchor = (chapterId, sectionNumber) => `${chapterId}-${sectionNumber}`;

/** 条の見出しの ID（#3-2-6-3。番号の前の「特仕」は外す） */
export const standardArticleAnchor = (number) => String(number).replace(/^\D+/u, '');

function textOf(node) {
  if (node.type === 'text') return node.value;
  return (node.children ?? []).map(textOf).join('');
}

const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

/** rehype: 基準書の見出しに番号の ID を付け、旧 ID の空のアンカーを前に置く */
export function rehypeStandardHeadingIds({ chapterId } = {}) {
  return (tree) => {
    const used = new Map();
    const legacyUsed = new Map();
    const walk = (node) => {
      const children = node.children ?? [];
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (child.type === 'element' && HEADINGS.has(child.tagName)) {
          const text = textOf(child);
          const base = generateHeadingId(text);
          const legacyCount = legacyUsed.get(base) ?? 0;
          legacyUsed.set(base, legacyCount + 1);
          const legacy = legacyCount > 0 ? `${base}-${legacyCount}` : base;
          const numbered = standardHeadingId(text, chapterId);
          let id = numbered ?? legacy;
          if (numbered) {
            const count = used.get(numbered) ?? 0;
            used.set(numbered, count + 1);
            if (count > 0) id = `${numbered}-${count}`;
          }
          child.properties = { ...(child.properties ?? {}), id };
          if (numbered && legacy !== id) {
            children.splice(i, 0, { type: 'element', tagName: 'span', properties: { id: legacy, ariaHidden: 'true' }, children: [] });
            i += 1;
          }
        } else if (child.children) {
          // 表を囲む <section>（mdxJsxFlowElement）の中の見出しにも付ける
          walk(child);
        }
      }
    };
    walk(tree);
  };
}

/** 目次（extractHeadings の結果）の ID を番号の ID に置き換える */
export function withStandardHeadingIds(headings, chapterId) {
  const used = new Map();
  return headings.map((heading) => {
    const numbered = standardHeadingId(heading.text, chapterId);
    if (!numbered) return heading;
    const count = used.get(numbered) ?? 0;
    used.set(numbered, count + 1);
    return { ...heading, id: count > 0 ? `${numbered}-${count}` : numbered };
  });
}
