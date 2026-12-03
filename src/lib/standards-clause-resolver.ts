import 'server-only';

import { generateHeadingId } from './heading-id.mjs';
import { buildClauseIndex, linkClauseReferences, lookupClause } from './standards-clause-links.mjs';
import { getStandardChapters, standardChapterPath } from './standards-articles';
import { getStandardDocuments, type StandardDocument } from './standards';

/**
 * 基準書の本文の条文の参照を、その条・節・章へのリンクにする（変換の規則は standards-clause-links.mjs）。
 * 行き先は表示中の文書 → 同じ機関の共通仕様書の順に引く。直前に「共仕」「共通仕様書」があれば共通仕様書、
 * 「特仕」「特記仕様書」があれば同じ機関の特記仕様書を先に引く。章の URL は近畿版への統合を standardChapterPath が処理する。
 */

type ClauseIndex = ReturnType<typeof buildClauseIndex>;
const indexCache = new Map<string, ClauseIndex>();

function indexOf(document: StandardDocument): ClauseIndex {
  const key = `${document.agencyId}/${document.documentId}`;
  let index = indexCache.get(key);
  if (!index) {
    index = buildClauseIndex(getStandardChapters(document.agencyId, document.documentId), {
      chapterHref: (chapter: { chapterId: string }) => standardChapterPath(document, chapter),
      anchorOf: generateHeadingId,
    });
    indexCache.set(key, index);
  }
  return index;
}

function candidates(document: StandardDocument, hint: 'common' | 'special' | null): StandardDocument[] {
  const siblings = getStandardDocuments(document.agencyId);
  const common = siblings.filter((doc) => doc.role === 'common');
  const special = siblings.filter((doc) => doc.title.includes('特記仕様書'));
  if (hint === 'common') return common;
  if (hint === 'special') return special;
  return [document, ...common.filter((doc) => doc.documentId !== document.documentId)];
}

export function linkStandardClauses(document: StandardDocument, markdown: string): string {
  return linkClauseReferences(markdown, (ref, hint) => {
    for (const doc of candidates(document, hint)) {
      const href = lookupClause(indexOf(doc), ref);
      if (href) return href;
    }
    return null;
  }).markdown;
}
