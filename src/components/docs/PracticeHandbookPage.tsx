import type { Metadata } from 'next';
import PageShell from '@/components/layout/PageShell';
import PageHeader from '@/components/layout/PageHeader';
import MetaCard from '@/components/ui/MetaCard/MetaCard';
import LinkTile from '@/components/ui/LinkTile/LinkTile';
import AuthorCard from '@/components/ui/AuthorCard/AuthorCard';
import HubStructuredData from '@/components/seo/HubStructuredData';
import { HandbookChapters } from '@/components/docs/PracticeHandbook';
import { getAllDocsMeta } from '@/lib/docs';
import { buildPageMetadata } from '@/lib/metadata';
import { categoryBreadcrumbHead } from '@/lib/category-breadcrumb';
import { getCategoryHubPath, getCategoryLabel } from '@/lib/categories';
import { topicPath } from '@/lib/route-paths';
import { handbookPath, publishedHandbooks, resolveHandbook, type HandbookConfig } from '@/lib/practice-handbook';

const CATEGORY = 'civil-practice';

export function buildHandbookMetadata(handbook: HandbookConfig): Metadata {
  return buildPageMetadata({ title: handbook.seoTitle, description: handbook.lead, path: handbookPath(handbook) });
}

/** 手引きのトップ（/practice/<手引き>）。章ごとに記事・法令・演習を並べる */
export default function PracticeHandbookPage({ handbook }: { handbook: HandbookConfig }) {
  const book = resolveHandbook(handbook, getAllDocsMeta());
  const path = handbookPath(handbook);
  const others = publishedHandbooks().filter((h) => h.id !== handbook.id);
  return (
    <PageShell variant="content" rail="860">
      <HubStructuredData path={path} name={handbook.title} description={handbook.lead} docs={book.docs} />
      <MetaCard padding="none" as="div" className="px-5 pb-8 sm:px-8 sm:pb-10">
        <PageHeader
          variant="inline"
          titleSize="lg"
          breadcrumb={[
            ...categoryBreadcrumbHead(CATEGORY),
            { label: getCategoryLabel(CATEGORY), href: getCategoryHubPath(CATEGORY) },
            { label: handbook.title },
          ]}
          title={handbook.title}
          lead={handbook.lead}
          meta={`${book.chapters.length}章 / 記事 ${book.docs.length}本`}
          className="border-b border-(--rule-soft) py-5 sm:py-6 dark:border-(--rule-soft)"
        />
        <nav aria-label="章から選ぶ" className="border-b border-(--rule-soft) py-4 dark:border-(--rule-soft)">
          <ol className="grid gap-x-6 sm:grid-cols-2">
            {book.chapters.map((c, i) => (
              <li key={c.id}>
                <a href={`#${c.id}`} className="focus-ring flex min-h-11 items-center gap-3 text-sm text-(--ink) hover:text-(--accent) hover:underline">
                  <span className="font-bold tabular-nums text-(--accent)">{i + 1}</span>{c.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <HandbookChapters book={book} />
        <nav aria-label="あわせて見る" className="grid gap-3 border-t border-(--rule-soft) pt-8 sm:grid-cols-2 dark:border-(--rule-soft)"
          data-cta="nav" data-cta-label="practice-handbook" data-cta-placement="handbook-foot">
          {others.map((h) => <LinkTile key={h.id} href={handbookPath(h)} title={h.title} description={h.lead} />)}
          <LinkTile href={topicPath(handbook.topic)} title="同じ分野の試験対策と基準書" description="過去問・公的基準・法令を分野でまとめたページ" />
        </nav>
      </MetaCard>
      <AuthorCard />
    </PageShell>
  );
}
