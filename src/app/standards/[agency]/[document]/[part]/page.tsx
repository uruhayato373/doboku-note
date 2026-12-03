import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import StandardChapterPage, { chapterPageMetadata, chapterPageParams } from '@/components/standards/pages/StandardChapterPage';
import StandardSectionPage, { sectionPageMetadata, sectionPageParams } from '@/components/standards/pages/StandardSectionPage';

/**
 * 基準書の章・節のページ（2026-12-03 に URL を番号の形へ）。
 *   /standards/<機関>/<文書>/<編-章>      … 章（例 /standards/mlit/common/3-2）
 *   /standards/<機関>/<文書>/<編-章-節>   … 節ページ（章を節ページに分けたときだけ。例 /standards/mlit/common/3-2-6）
 * 旧 URL（…/chapters/<章>[/sections/<節>]）は _redirects で 301（scripts/lib/standards-part-targets.mjs）。
 */
type Params = { agency: string; document: string; part: string };

export const dynamicParams = false;

const SECTION_PART = /^(\d+-\d+)-(\d+)$/u;

function route(params: Params) {
  const section = SECTION_PART.exec(params.part);
  if (section) return { kind: 'section' as const, params: { agency: params.agency, document: params.document, chapter: section[1]!, section: section[2]! } };
  if (/^\d+-\d+$/u.test(params.part)) return { kind: 'chapter' as const, params: { agency: params.agency, document: params.document, chapter: params.part } };
  return null;
}

export function generateStaticParams(): Params[] {
  return [
    ...chapterPageParams().map((p) => ({ agency: p.agency, document: p.document, part: p.chapter })),
    ...sectionPageParams().map((p) => ({ agency: p.agency, document: p.document, part: `${p.chapter}-${p.section}` })),
  ];
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const target = route(await params);
  if (!target) return { title: 'ページが見つかりません', robots: { index: false, follow: false } };
  return target.kind === 'chapter'
    ? chapterPageMetadata({ params: Promise.resolve(target.params) })
    : sectionPageMetadata({ params: Promise.resolve(target.params) });
}

export default async function StandardPartPage({ params }: { params: Promise<Params> }) {
  const target = route(await params);
  if (!target) notFound();
  return target.kind === 'chapter'
    ? <StandardChapterPage params={Promise.resolve(target.params)} />
    : <StandardSectionPage params={Promise.resolve(target.params)} />;
}
