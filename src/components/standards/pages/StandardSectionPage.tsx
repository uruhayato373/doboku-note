import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { PrevNextPair } from '@/components/ui/PrevNextNav/PrevNextNav';
import remarkGfm from 'remark-gfm';
import PageShell from '@/components/layout/PageShell';
import TwoColumnShell from '@/components/layout/TwoColumnShell';
import AdSlot from '@/components/ads/AdSlot';
import { CTA_STACK_CLASS } from '@/lib/cta-stack';
import SafeMdx from '@/components/mdx/SafeMdx';
import MetaCard from '@/components/ui/MetaCard/MetaCard';
import StandardsArticleHeader from '@/components/standards/StandardsArticleHeader';
import StandardVerbatimTable from '@/components/standards/StandardVerbatimTable';
import ArticleImage from '@/components/ui/ArticleImage/ArticleImage';
import StandardScrollTable from '@/components/standards/StandardScrollTable';
import StandardsAttribution from '@/components/standards/StandardsAttribution';
import StandardsNavigation from '@/components/standards/StandardsNavigation';
import { extractHeadings } from '@/lib/toc';
import StandardTopicLinks from '@/components/standards/StandardTopicLinks';
import StandardReferenceLinks from '@/components/standards/StandardReferenceLinks';
import QualificationBridge from '@/components/ui/QualificationBridge/QualificationBridge';
import { StandardsEndBanner, StandardsInlineBanner } from '@/components/standards/StandardsAffiliateBanners';
import { planInlineSlots, withInlineSlots } from '@/lib/standards-inline-slots.mjs';
import { linkStandardClauses } from '@/lib/standards-clause-resolver';
import StandardClauseLink from '@/components/standards/StandardClauseLink';
import StandardArticleNotes from '@/components/standards/StandardArticleNotes';
import { withArticleNotes } from '@/lib/standards-article-notes';
import StandardExamLinks from '@/components/standards/StandardExamLinks';
import { withExamLinks } from '@/lib/standards-exam-links-resolver';
import { standardsSidebarContinuation } from '@/lib/standards-sidebar-continuation';
import { rehypeStandardHeadingIds, withStandardHeadingIds } from '@/lib/standards-heading-ids.mjs';
import rehypeBareUrls from '@/lib/rehype-bare-urls.mjs';
import rehypeScrollableFocus from '@/lib/rehype-scrollable-focus';
import rehypeShortTableCells from '@/lib/rehype-short-table-cells';
import { buildPageMetadata } from '@/lib/metadata';
import { getReferencedStandardDocuments, getStandardDocuments, standardDocumentPath } from '@/lib/standards';
import {
  getStandardChapterSection,
  getStandardChapters,
  standardBookLabel,
  standardChapterHeading,
  standardChapterOgpUrl,
  isStandardChapterMerged,
  hasOwnStandardChapterPage,
  isStandardChapterIndexable,
  standardChapterPath,
  standardSectionPagePath,
  standardSectionPageRange,
} from '@/lib/standards-articles';
import { getTopicsForStandardText } from '@/lib/topics';
import { buildStandardSectionStructuredData } from '@/lib/standards-structured-data';
import { standardsAgencyPath } from '@/lib/route-paths';
import { getAreaLabel } from '@/lib/content-taxonomy';

type Params = { agency: string; document: string; chapter: string; section: string };


/** 節ページは splitBySection の章（manifest。判定は build-standard-articles.mjs）だけに作る。 */
export function sectionPageParams(): Params[] {
  return getStandardDocuments().filter((document) => !isStandardChapterMerged(document.agencyId, document.documentId)).flatMap((document) =>
    getStandardChapters(document.agencyId, document.documentId)
      .filter((chapter) => chapter.splitBySection && hasOwnStandardChapterPage(document, chapter))
      .flatMap((chapter) =>
        chapter.sections.map((section) => ({
          agency: document.agencyId,
          document: document.documentId,
          chapter: chapter.chapterId,
          section: String(section.number),
        })),
      ),
  );
}

function resolve(params: Params) {
  const number = Number(params.section);
  if (!Number.isInteger(number)) return null;
  return getStandardChapterSection(params.agency, params.document, params.chapter, number);
}

export async function sectionPageMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const resolved = resolve(await params);
  if (!resolved) return { title: '節が見つかりません', robots: { index: false, follow: false } };
  const { document: entry, chapter, section } = resolved;
  const articleNames = section.articles.slice(0, 3).map((article) => article.title).join('・');
  const base = buildPageMetadata({
    title: `${section.headingText}（${chapter.chapterTitle}）｜${entry.title}`,
    description:
      `${entry.agencyName}「${entry.title}」${chapter.title} ${section.headingText}の全文。` +
      `${section.articles.length}条を条・項の構造で読めます` +
      `${articleNames ? `（${articleNames} ほか）` : ''}。`,
    path: standardSectionPagePath(entry, chapter, section.number),
  });
  // OGP は章のカードを使う（機関名 + 第N編 + 第M章）。節ごとには作らない。
  const ogpUrl = standardChapterOgpUrl(entry, chapter);
  const withImage: Metadata = {
    ...base,
    openGraph: {
      ...base.openGraph,
      images: [{ url: ogpUrl, width: 1200, height: 630, alt: chapter.title }],
    },
    twitter: { card: 'summary_large_image', title: `${section.headingText}｜${chapter.title}`, images: [ogpUrl] },
  };
  // 索引の可否は章と同じ（canonical 機関以外は noindex, follow）。
  return isStandardChapterIndexable(entry, chapter) ? withImage : { ...withImage, robots: { index: false, follow: true } };
}

export default async function StandardSectionPage({ params }: { params: Promise<Params> }) {
  const resolvedParams = await params;
  const resolved = resolve(resolvedParams);
  if (!resolved) notFound();
  const { document: entry, chapter, section, index, markdown } = resolved;
  const inlinePlan = planInlineSlots(markdown);
  const inlineSlots = inlinePlan.insertAt.map(({ slot }) => slot);
  // 右の欄の最後の追従ブロックの目次（本文の 節・条。id は standards-heading-ids.mjs の番号の規則）
  const followHeadings = withStandardHeadingIds(extractHeadings(markdown, 2, 3), chapter.chapterId);
  const railGroups = standardsSidebarContinuation(entry, chapter, inlinePlan.chars);
  const pages = standardSectionPageRange(chapter, index);
  const previous = chapter.sections[index - 1];
  const next = chapter.sections[index + 1];
  const relatedTopics = getTopicsForStandardText(entry, markdown);
  const referencedDocuments = getReferencedStandardDocuments(entry, markdown);
  const schema = buildStandardSectionStructuredData(entry, chapter, section, pages);

  // 章ページ（chapters/[chapter]/page.tsx）と同じ描画設定。数式は無いので KaTeX は積まない。
  const mdxOptions = {
    blockJS: false as const,
    blockDangerousJS: true as const,
    mdxOptions: { remarkPlugins: [remarkGfm], rehypePlugins: [() => rehypeStandardHeadingIds({ chapterId: chapter.chapterId }), rehypeBareUrls, rehypeScrollableFocus, rehypeShortTableCells] },
  };
  const components = {
    pre: StandardVerbatimTable,
    // 中国版に差し込んだ地方の訂正・追加のうち、原本の図（画像）を出す
    ArticleImage,
    // <SourceRef> は表・図の出所ページの目印（生成器が置き、check-standard-articles とエージェントの照合が読む）。
    // 原本の逐語ページは 2026-10-26 に公開をやめたので、サイトには何も出さない
    SourceRef: () => null,
    // はみ出すときだけキーボードで操作でき、案内を出す（scrollable-region-focusable）
    table: StandardScrollTable,
    StandardsInlineBanner: ({ slot }: { slot: string }) => <StandardsInlineBanner slot={slot} inlineSlots={inlineSlots} />,
    // 本文中の条文の参照（第1編1-1-1-22 など）のリンク（linkStandardClauses が置く）
    StandardClauseLink,
    // 国交省版の条の「地方整備局との違い」の注記（withArticleNotes が置く）
    StandardArticleNotes,
    // 国交省版の条の項の「この条文を使う過去問」（withExamLinks が置く）
    StandardExamLinks,
  };

  return (
    <PageShell
      variant="article"
      beforeHeader={(
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      )}
    >
      <TwoColumnShell
        gutter="flush-mobile"
        stretchAside
        aside={(
          <StandardsNavigation
            agencyId={resolvedParams.agency}
            currentDocument={entry}
            currentChapter={chapter}
            currentSection={section.number}
            inlineSlots={inlineSlots}
            railGroups={railGroups}
            followHeadings={followHeadings}
          />
        )}
      >
        <MetaCard
          as="article"
          padding="none"
          className="overflow-hidden px-(--article-pad) py-12 transition-colors duration-300 max-zenn-sp:rounded-none max-zenn-sp:border-x-0 max-zenn-sp:px-(--article-gutter-sp) max-zenn-sp:py-[35px]"
        >
          <StandardsArticleHeader
            breadcrumb={[
              { label: 'ホーム', href: '/' },
              { label: getAreaLabel('standards'), href: '/standards' },
              { label: entry.agencyName, href: standardsAgencyPath(entry.agencyId) },
              {
                label: entry.role === 'common' ? '土木工事共通仕様書' : entry.title,
                href: standardDocumentPath(entry),
              },
              { label: standardChapterHeading(chapter), href: standardChapterPath(entry, chapter) },
            ]}
            label={`${standardBookLabel(chapter)} ${standardChapterHeading(chapter)}`}
            title={section.headingText}
            meta={[entry.agencyName, entry.edition].filter((item): item is string => Boolean(item))}
          />

          <div className="mt-6 zenn-desktop:hidden">
            <StandardsNavigation
              agencyId={resolvedParams.agency}
              currentDocument={entry}
              currentChapter={chapter}
              currentSection={section.number}
              variant="mobile"
            />
          </div>

          <div
            className="prose-blog mt-7 [&>h2:first-child]:mt-0"
            data-standards-chapter={chapter.chapterId}
            data-standards-section={section.number}
          >
            <SafeMdx source={withExamLinks(withArticleNotes(withInlineSlots(linkStandardClauses(entry, markdown)), entry), entry)} components={components} options={mdxOptions} />
          </div>

          <nav aria-label="前後の節" className="mt-8 border-t border-(--rule-soft) pt-6">
            <PrevNextPair
              prev={previous ? { href: standardSectionPagePath(entry, chapter, previous.number), title: previous.headingText } : null}
              next={next ? { href: standardSectionPagePath(entry, chapter, next.number), title: next.headingText } : null}
              prevLabel="前の節"
              nextLabel="次の節"
              data={{ 'data-cta': 'nav', 'data-cta-label': 'standards-section-nav' }}
            />
          </nav>

          <StandardReferenceLinks documents={referencedDocuments} />
          <StandardTopicLinks topics={relatedTopics} />
          <div className="mt-8">
            <QualificationBridge placement="standards-chapter-footer" />
          </div>
          <StandardsEndBanner pageKind="standards" inlineSlots={inlineSlots} />
          <StandardsAttribution document={entry} item={chapter.item} pages={{ first: chapter.firstPage, last: chapter.lastPage }} />
        </MetaCard>
        <div className="mt-10 max-zenn-sp:px-(--article-gutter-sp)"><AdSlot slot="endMultiplex" className={CTA_STACK_CLASS} /></div>
      </TwoColumnShell>
    </PageShell>
  );
}
