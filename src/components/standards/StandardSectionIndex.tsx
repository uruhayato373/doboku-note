import Link from 'next/link';
import Arrow from '@/components/ui/Arrow/Arrow';
import type { StandardDocument } from '@/lib/standards';
import type { StandardChapter } from '@/lib/standards-articles';
import { standardSectionPagePath } from '@/lib/standards-articles';
import { standardArticleAnchor } from '@/lib/standards-heading-ids.mjs';

/**
 * 節ページに分けた章（splitBySection）の章ページ本文。節ごとに条の見出しまで並べ、
 * 条は節ページの該当アンカーへ直接飛べるようにする（章ページで探していた条にそのまま届く）。
 * アンカーは standards-heading-ids.mjs の番号の規則（本文の見出しへ ID を振る関数と同じ）。
 */
export default function StandardSectionIndex({
  document,
  chapter,
}: {
  document: StandardDocument;
  chapter: StandardChapter;
}) {
  return (
    <section aria-labelledby="chapter-sections" data-standards-section-index={chapter.chapterId}>
      <h2 id="chapter-sections" className="text-2xl font-bold text-(--ink)">節から読む</h2>
      <ol className="mt-5 space-y-4">
        {chapter.sections.map((section) => {
          const href = standardSectionPagePath(document, chapter, section.number);
          return (
            <li key={section.number} className="border border-(--rule-soft) bg-(--paper) dark:border-(--rule-soft)">
              <Link
                href={href}
                className="focus-ring flex min-h-14 items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-(--accent-fill)"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-(--ink)">{section.headingText}</span>
                  {section.articles.length > 0 && (
                    <span className="mt-1 block font-mono text-[11px] text-(--ink-muted)">{section.articles.length}条</span>
                  )}
                </span>
                <Arrow className="font-mono text-[11px] text-(--ink-muted)" />
              </Link>
              {section.articles.length > 0 && (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t border-(--rule-soft) px-4 py-3 text-[13px] leading-[1.7]">
                  {section.articles.map((article) => (
                    <li key={article.number}>
                      <Link
                        href={`${href}#${standardArticleAnchor(article.number)}`}
                        className="focus-ring inline-flex min-h-8 items-center text-(--ink-body) hover:text-(--accent) hover:underline"
                      >
                        {article.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
