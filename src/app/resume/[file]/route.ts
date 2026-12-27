import { notFound } from 'next/navigation';
import { getAllDocsMeta, getDoc, getDocsMetaByCategory } from '@/lib/docs';
import { buildResumeIndex, isResumable, resumeHeadings } from '@/lib/resume/index-data';
import type { TocHeading } from '@/lib/toc';

type Params = { file: string };

// 静的書き出しで JSON ファイルとして出す（out/resume/<資格>.json）。「前回の続き」の記録がある端末だけが、その資格の 1 本を読む。
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return [...new Set(getAllDocsMeta().filter(isResumable).map((d) => d.category!))].map((category) => ({ file: `${category}.json` }));
}

export async function GET(_request: Request, { params }: { params: Promise<Params> }) {
  const category = (await params).file.replace(/\.json$/, '');
  const docs = getDocsMetaByCategory(category).filter((d) => !d.hideFromCategory);
  if (docs.length === 0) notFound();
  const all = new Map(getAllDocsMeta().map((d) => [d.slug, d]));
  const headings = new Map<string, TocHeading[]>();
  for (const doc of docs.filter(isResumable)) {
    const full = await getDoc(doc.slug);
    headings.set(doc.slug, full ? resumeHeadings(full.content) : []);
  }
  return Response.json(buildResumeIndex(category, docs, (doc) => headings.get(doc.slug) ?? [], (slug) => all.get(slug)));
}
