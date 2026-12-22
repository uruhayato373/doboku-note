import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import PageShell from '@/components/layout/PageShell';
import MetaCard from '@/components/ui/MetaCard/MetaCard';
import PageHeader from '@/components/layout/PageHeader';
import TwoColumnShell from '@/components/layout/TwoColumnShell';
import StandardsAttribution from '@/components/standards/StandardsAttribution';
import { LinkRowList } from '@/components/ui/LinkRow/LinkRow';
import StandardAgencySources from '@/components/standards/StandardAgencySources';
import StandardDocumentCard from '@/components/standards/StandardDocumentCard';
import StandardsNavigation from '@/components/standards/StandardsNavigation';
import { StandardsEndBanner } from '@/components/standards/StandardsAffiliateBanners';
import { buildPageMetadata } from '@/lib/metadata';
import { getStandardDocuments, getStandardsCatalog } from '@/lib/standards';
import { standardsAgencyPath } from '@/lib/route-paths';
import { getStandardChapters } from '@/lib/standards-articles';
import { getAreaLabel } from '@/lib/content-taxonomy';
import { extractStandardEdition, standardsAgencyAbbreviation, standardsAgencyCommonTitle } from '@/lib/standards-labels.mjs';

type Params = { agency: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return getStandardsCatalog().agencies.map((agency) => ({ agency: agency.agencyId }));
}

/** 共通仕様書を持たない発行元（本省の施工管理基準など）は、収録している文書名で見出しを立てる */
function agencyHeading(agencyName: string, documents: { title: string }[]): string {
  const [only] = documents;
  return documents.length === 1 && only ? `${agencyName} ${only.title}` : `${agencyName} 公開の技術基準`;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { agency } = await params;
  const entry = getStandardsCatalog().agencies.find((candidate) => candidate.agencyId === agency);
  if (!entry) return { title: '発行機関が見つかりません', robots: { index: false, follow: false } };
  const documents = getStandardDocuments(agency);
  const commonDoc = documents.find((document) => document.role === 'common') ?? null;
  const abbreviation = standardsAgencyAbbreviation(entry.agencyName);
  const leadDoc = commonDoc ?? documents[0] ?? null;
  return buildPageMetadata({
    title: commonDoc
      ? standardsAgencyCommonTitle(entry.agencyName, commonDoc.title, documents)
      : agencyHeading(entry.agencyName, documents),
    description: `${entry.agencyName}${abbreviation ? `（${abbreviation}）` : ''}が公開する${leadDoc ? `「${leadDoc.title}」` : '技術基準'}${entry.documentCount > 1 ? `ほか${entry.documentCount}文書` : ''}、全${entry.pages.toLocaleString('ja-JP')}ページの文字起こし一覧。原典・版・QA情報を明示しています。`,
    path: standardsAgencyPath(agency),
  });
}

export default async function StandardsAgencyPage({ params }: { params: Promise<Params> }) {
  const { agency } = await params;
  const entry = getStandardsCatalog().agencies.find((candidate) => candidate.agencyId === agency);
  if (!entry) notFound();
  const documents = getStandardDocuments(agency);
  const commonDoc = documents.find((document) => document.role === 'common') ?? null;
  const edition = commonDoc ? extractStandardEdition(commonDoc.title) : null;

  return (
    <PageShell variant="default">
      <TwoColumnShell
        as="div"
        mainClassName="py-8 sm:py-10"
        aside={<StandardsNavigation agencyId={agency} />}
      >

        <MetaCard padding="none" as="div" className="px-5 pb-8 sm:px-8 sm:pb-10 lg:px-10">
      <PageHeader
        variant="inline"
        className="border-b border-(--rule-soft) py-6 sm:py-8"
        breadcrumb={[{ label: 'ホーム', href: '/' }, { label: getAreaLabel('standards'), href: '/standards' }, { label: entry.agencyName }]}
        title={commonDoc ? `${entry.agencyName} 土木工事共通仕様書${edition ? `（${edition}）` : ''}` : agencyHeading(entry.agencyName, documents)}
        meta={<span className="text-sm">{entry.documentCount}文書 · {entry.pages.toLocaleString('ja-JP')}ページ</span>}
      />
        <div className="pt-5">
        {commonDoc && <StandardAgencySources document={commonDoc} />}
        <section aria-labelledby="agency-documents">
          <h2 id="agency-documents" className="mb-2 text-2xl font-bold text-(--ink)">収録文書</h2>
          <LinkRowList className="grid gap-x-5 sm:grid-cols-2" data={{ 'data-standards-list': 'documents' }}>
            {documents.map((document) => (
              <StandardDocumentCard key={document.documentId} document={document} variant="row" chapterCount={getStandardChapters(agency, document.documentId).length} />
            ))}
          </LinkRowList>
        </section>
        </div>
        </MetaCard>
        <div className="mt-6 zenn-desktop:hidden">
          <StandardsNavigation agencyId={agency} variant="mobile" />
        </div>
        <StandardsEndBanner pageKind="standards-list" />
        {commonDoc ? <StandardsAttribution document={commonDoc} /> : <StandardsAttribution />}
      </TwoColumnShell>
    </PageShell>
  );
}
