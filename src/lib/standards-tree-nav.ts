import 'server-only';

import { getStandardDocuments, type StandardDocument } from '@/lib/standards';
import { getStandardChapters, hasStandardChapters, standardChapterPath, standardSectionPagePath, type StandardChapter } from '@/lib/standards-articles';
import { standardSectionAnchor } from '@/lib/standards-heading-ids.mjs';

/**
 * 右の欄を 編 → 章 → 節 の 1 本の目次にする文書＝章を構造化した文書（manifest のある文書）。
 * 章の無い文書は右の欄に同じ機関の文書一覧だけを出す（原本の逐語ページ＝分冊は 2026-10-26 に公開をやめた）。
 */
export function usesTreeNav(document: Pick<StandardDocument, 'agencyId' | 'documentId'>): boolean {
  return hasStandardChapters(document.agencyId, document.documentId);
}

export function treeNavDocumentKeys(): { agency: string; document: string }[] {
  return getStandardDocuments()
    .filter((document) => usesTreeNav(document))
    .map((document) => ({ agency: document.agencyId, document: document.documentId }));
}

/** 目次の節 1 件。表示中の章は HTML に書き、他の章は toc.json から開いたときに読む。 */
export type StandardTreeSection = { number: number; title: string; href: string };

/**
 * 節のリンク先。節ページに分けた章は節ページ、分けていない章は章ページの見出しアンカー
 * （アンカーは standards-heading-ids.mjs の番号の規則・#3-2-6）。
 */
export function standardTreeSections(
  document: Pick<StandardDocument, 'agencyId' | 'documentId'>,
  chapter: StandardChapter,
  { samePage }: { samePage: boolean },
): StandardTreeSection[] {
  const chapterPath = standardChapterPath(document, chapter);
  return chapter.sections.map((section) => {
    const anchor = `#${standardSectionAnchor(chapter.chapterId, section.number)}`;
    return {
      number: section.number,
      title: section.title,
      href: chapter.splitBySection
        ? standardSectionPagePath(document, chapter, section.number)
        : samePage ? anchor : `${chapterPath}${anchor}`,
    };
  });
}

/** toc.json の中身（章 ID → 節の並び）。全章の節を HTML に書くと 1 ページ約 1MB 増えるので分けて配る。 */
export function standardTreeToc(
  document: Pick<StandardDocument, 'agencyId' | 'documentId'>,
): Record<string, StandardTreeSection[]> {
  return Object.fromEntries(
    getStandardChapters(document.agencyId, document.documentId)
      .filter((chapter) => chapter.sections.length > 0)
      .map((chapter) => [chapter.chapterId, standardTreeSections(document, chapter, { samePage: false })]),
  );
}

export function standardTreeTocPath(document: Pick<StandardDocument, 'agencyId' | 'documentId'>): string {
  return `/standards/${document.agencyId}/${document.documentId}/toc.json`;
}
