import { operationLinkProps } from '@/config/adsense';
import type { DocMeta } from '@/lib/docs';
import { findYearSiblings } from '@/lib/exam-year-nav.mjs';
import PrevNextNav from '@/components/ui/PrevNextNav/PrevNextNav';

interface ExamYearNavProps {
  currentSlug: string;
  categoryArticles: DocMeta[];
  /** 上の「次の1件」（PrimaryNext）で出した記事。ここでは重ねない */
  omit?: string | undefined;
}

/** 過去問の年度ナビ。同じ試験の前後の年度へ、記事を読み終えた位置から移れるようにする */
export default function ExamYearNav({ currentSlug, categoryArticles, omit }: ExamYearNavProps) {
  const { older, newer } = findYearSiblings(currentSlug, categoryArticles.map((m) => m.slug));
  const find = (slug: string | null) => slug === omit ? null : categoryArticles.find((m) => m.slug === slug) ?? null;

  const prev = find(older);
  const next = find(newer);
  if (!prev && !next) return null;

  return (
    <div className="mt-8">
      <PrevNextNav
        heading="ほかの年度の過去問"
        track="exam-year-nav"
        prev={prev}
        next={next}
        prevLabel="前の年度"
        nextLabel="次の年度"
        data={operationLinkProps()}
      />
    </div>
  );
}
