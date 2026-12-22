/**
 * 共通仕様書の条の項から、その項が正誤の根拠になる過去問の設問へ結ぶ（「この条文を使う過去問」）。
 * 対応の正本は config/standards-exam-links.json。ページ（standards-exam-links-resolver.ts）と
 * 検査（scripts/checks/check-standards-links.mjs）が同じ規則を使う。
 */
import { generateHeadingId } from './heading-id.mjs';

// 節ページの本文は見出しが 1 段上がる（条が ##・項が ###）。章の Markdown は条が ###・項が ####
const ARTICLE_LINE = /^#{2,3} +(\d+-\d+-\d+-\d+)(?:\s|$)/u;
const ITEM_LINE = /^#{3,4} +(\d+)\. /u;
const HEADING_LINE = /^#{1,6} /u;
const QUESTION_LINE = /^## +問題 No\.(\d+)\s*$/u;

export const examLinkKey = (article, item) => `${article}/${item}`;

/** 設問の見出しの ID（過去問ページの #問題-no32） */
export const examQuestionAnchor = (question) => generateHeadingId(`問題 No.${question}`);

/** 条の項（「12. …」の見出し）の範囲を拾う。start は見出しの行、end は次の見出しの行（無ければ末尾）。 */
export function standardArticleItems(markdown) {
  const lines = markdown.split('\n');
  const items = [];
  let article = null;
  let open = null;
  let fenced = false;
  lines.forEach((line, index) => {
    if (/^\s*(`{3,}|~{3,})/u.test(line)) fenced = !fenced;
    if (fenced || !HEADING_LINE.test(line)) return;
    if (open) open.end = index;
    open = null;
    const heading = ARTICLE_LINE.exec(line);
    const item = ITEM_LINE.exec(line);
    if (heading) article = heading[1];
    else if (!item && /^#{1,3} /u.test(line)) article = null;
    if (article && item) {
      open = { article, item: Number(item[1]), start: index, end: lines.length };
      items.push(open);
    }
  });
  return items.map((entry) => ({ ...entry, text: lines.slice(entry.start + 1, entry.end).join('\n') }));
}

/**
 * 項の本文の終わりに <StandardExamLinks> を差し込む。keys に無い項・条の外は触らない。
 * 項の直後に広告枠があるときは、本文と案内が離れないよう枠の前に置く。
 * @param {string} markdown
 * @param {Set<string>} keys examLinkKey の集合
 */
export function insertExamLinks(markdown, keys) {
  if (keys.size === 0) return markdown;
  const lines = markdown.split('\n');
  const targets = standardArticleItems(markdown).filter((entry) => keys.has(examLinkKey(entry.article, entry.item)));
  for (const { article, item, start, end } of targets.reverse()) {
    let at = end;
    while (at > start + 1 && (!lines[at - 1].trim() || lines[at - 1].startsWith('<StandardsInlineBanner '))) at -= 1;
    lines.splice(at, 0, '', `<StandardExamLinks number="${article}" item="${item}" />`, '');
  }
  return lines.join('\n');
}

/** 過去問の MDX を設問ごとに分ける（設問番号 → 本文）。 */
export function examQuestionSections(mdx) {
  const sections = new Map();
  let current = null;
  for (const line of mdx.split('\n')) {
    const question = QUESTION_LINE.exec(line);
    if (question) sections.set((current = Number(question[1])), []);
    else if (/^## /u.test(line)) current = null;
    else if (current !== null) sections.get(current).push(line);
  }
  return new Map([...sections].map(([number, body]) => [number, body.join('\n')]));
}
