import ArticleThumbRow from "@/components/ui/ArticleThumbRow/ArticleThumbRow";
import SectionHeading from '@/components/home/SectionHeading';
import { getPublicDocPath } from '@/lib/content-routes';
import { formatDotDate } from "@/lib/display-date";
import { WIDE_CONTAINER } from '@/components/layout/container';
import type { CardImage } from '@/lib/site-thumbnail';

export interface LatestArticle {
  slug: string;
  title: string;
  category?: string | undefined;
  categoryLabel?: string | undefined;
  date?: string | undefined;
  tags?: string[] | undefined;
  image?: CardImage | undefined;
}

interface LatestArticlesProps {
  articles: LatestArticle[];
}

export default function LatestArticles({ articles }: LatestArticlesProps) {
  if (!articles || articles.length === 0) return null;
  // 写真・資格名・日付・題名・矢印を優先し、Read と写真上の帯（題名と重なる）は省く（2026-12-21 表示監査・DN-1514）。1 列、1024px 以上で 2 列
  return (
    <section id="latest" className={`scroll-mt-24 ${WIDE_CONTAINER} py-8 sm:py-10`} data-cta="nav" data-cta-label="home-latest">
      <SectionHeading>最新の記事</SectionHeading>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-x-4">
        {articles.map((a) => {
          const date = formatDotDate(a.date);
          return (
            <ArticleThumbRow
              key={a.slug}
              variant="feed"
              framed
              chevron
              band={false}
              thumb="wide"
              href={getPublicDocPath(a.slug)}
              title={a.title}
              image={a.image}
              eyebrow={(a.categoryLabel || date) && <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {a.categoryLabel && <span className="font-bold text-(--accent)">{a.categoryLabel}</span>}
                {date && <span className="tabular-nums">{date}</span>}
              </span>}
            />
          );
        })}
      </div>
    </section>
  );
}
