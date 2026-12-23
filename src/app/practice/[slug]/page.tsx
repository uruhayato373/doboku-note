import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { buildDocMetadata, renderDocPage } from '@/components/docs/DocPage';
import { findLegacySlugForPublicRoute, getAllPublicDocRoutes } from '@/lib/content-routes';
import { NOT_FOUND_TITLE } from '@/lib/metadata';
import PracticeHandbookPage, { buildHandbookMetadata } from '@/components/docs/PracticeHandbookPage';
import { publishedHandbooks } from '@/lib/practice-handbook';

type Params = { slug: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  const articles = getAllPublicDocRoutes().filter((route) => route.area === 'practice').map((route) => ({ slug: route.localSlug }));
  return [...articles, ...publishedHandbooks().map((handbook) => ({ slug: handbook.slug }))];
}

// 記事ではなく、記事を束ねた手引きのトップ（config/practice-handbooks.json）
const findHandbook = (slug: string) => publishedHandbooks().find((handbook) => handbook.slug === slug);

function resolve(slug: string): string | null {
  return findLegacySlugForPublicRoute('practice', 'civil-practice', null, slug);
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const handbook = findHandbook(slug);
  if (handbook) return buildHandbookMetadata(handbook);
  const resolved = resolve(slug);
  return resolved
    ? buildDocMetadata(resolved)
    : { title: NOT_FOUND_TITLE, robots: { index: false, follow: false } };
}

export default async function PracticeDocPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const handbook = findHandbook(slug);
  if (handbook) return <PracticeHandbookPage handbook={handbook} />;
  const resolved = resolve(slug);
  if (!resolved) notFound();
  return renderDocPage(resolved);
}
