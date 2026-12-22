import 'server-only';

import examLinks from '../../config/standards-exam-links.json';
import docMetaIndex from '@/config/doc-meta-index.json';
import { getPublicDocPath } from '@/lib/content-routes';
import { examLinkKey, examQuestionAnchor, insertExamLinks } from '@/lib/standards-exam-links.mjs';

/**
 * 「この条文を使う過去問」の行き先。公開中の過去問だけを返す（非公開の過去問は差し込みごと消える）。
 * 設問の実在と、解説から条へ戻るリンクは npm run check-standards-links が止める。
 */
export type StandardExamLink = { href: string; category: string; paper: string; question: number; choice: number; topic: string };

type Meta = { title: string; category: string; published?: boolean };
const docs = (docMetaIndex as unknown as { docs: Record<string, Meta> }).docs;

const linksByItem = new Map<string, StandardExamLink[]>();
for (const entry of examLinks.entries) {
  const meta = docs[entry.doc];
  if (!meta || meta.published === false) continue;
  const key = examLinkKey(entry.article, entry.item);
  linksByItem.set(key, [...(linksByItem.get(key) ?? []), {
    href: `${getPublicDocPath(entry.doc)}#${examQuestionAnchor(entry.question)}`,
    category: meta.category,
    paper: meta.title,
    question: entry.question,
    choice: entry.choice,
    topic: entry.topic,
  }]);
}

export function getStandardExamLinks(article: string, item: number): StandardExamLink[] {
  return linksByItem.get(examLinkKey(article, item)) ?? [];
}

/** 照合した版（国交省版）の章・節の本文にだけ差し込む。広告枠などの行の位置を使う処理より後に呼ぶ。 */
export function withExamLinks(markdown: string, document: { agencyId: string; documentId: string }): string {
  if (`${document.agencyId}/${document.documentId}` !== examLinks.document) return markdown;
  return insertExamLinks(markdown, new Set(linksByItem.keys()));
}
