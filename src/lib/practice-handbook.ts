import config from '../../config/practice-handbooks.json';
import type { DocMeta } from '@/lib/docs';

/**
 * 実務の手引き（config/practice-handbooks.json）。道路・河川などの管理の仕事を手続きの順に並べた目次。
 * 記事の URL は変えず、記事の横（狭い画面は本文の前）に目次を出し、前後の記事もこの順でつなぐ。
 * published: false の手引き・棚はどの画面にも出ない。手元で見るときは PRACTICE_PREVIEW=1 を付けて dev を起動する。
 */
type HandbookChapterConfig = { id: string; title: string; summary: string; slugs: string[]; laws?: string[]; drills?: string[] };
export type HandbookConfig = {
  id: string; slug: string; published: boolean; title: string; seoTitle: string; lead: string; topic: string;
  chapters: HandbookChapterConfig[];
};
type ShelfConfig = { id: string; title: string; description: string; handbooks?: string[]; blocks: string[] };

const isOn = (entry: { published: boolean }) => entry.published || process.env['PRACTICE_PREVIEW'] === '1';

const PRACTICE_CATEGORY = 'civil-practice';
const docSlug = (suffix: string) => `${PRACTICE_CATEGORY}-${suffix}`;
const lawSlug = (suffix: string) => `laws-${suffix}`;

export const publishedHandbooks = (): HandbookConfig[] => (config.handbooks as HandbookConfig[]).filter(isOn);
export const practiceShelves = (): ShelfConfig[] | null => (isOn(config.shelves) ? (config.shelves.items as ShelfConfig[]) : null);
export const handbookPath = (handbook: { slug: string }): string => `/practice/${handbook.slug}`;

/** 記事 1 本が属する手引きと章。記事の一覧が要らない所（パンくず・構造化データ）が使う */
export function handbookOfDoc(slug: string, handbooks: readonly HandbookConfig[] = publishedHandbooks()) {
  for (const handbook of handbooks) {
    const chapter = handbook.chapters.find((c) => c.slugs.some((s) => docSlug(s) === slug));
    if (chapter) return { handbook, chapter };
  }
  return null;
}

/** 公開中の記事だけで章を組む。記事が 1 本も無い章は出さない */
export function resolveHandbook(handbook: HandbookConfig, docs: readonly DocMeta[]) {
  const bySlug = new Map(docs.filter((d) => d.published === true && !d.hideFromCategory).map((d) => [d.slug, d]));
  const pick = (slugs: readonly string[] | undefined, toSlug: (s: string) => string) =>
    (slugs ?? []).flatMap((s) => bySlug.get(toSlug(s)) ?? []);
  const chapters = handbook.chapters
    .map((c) => ({
      id: c.id, title: c.title, summary: c.summary,
      docs: pick(c.slugs, docSlug), laws: pick(c.laws, lawSlug), drills: pick(c.drills, docSlug),
    }))
    .filter((c) => c.docs.length > 0);
  return { handbook, chapters, docs: chapters.flatMap((c) => c.docs) };
}

/** 記事の現在地と前後。手引きに入っていなければ null。docs は法令ページも含む全記事を渡すと、章の法令まで結べる */
export function handbookPosition(
  category: string | undefined,
  slug: string,
  docs: readonly DocMeta[],
  handbooks: readonly HandbookConfig[] = publishedHandbooks(),
) {
  if (category !== PRACTICE_CATEGORY) return null;
  const found = handbookOfDoc(slug, handbooks);
  if (!found) return null;
  const book = resolveHandbook(found.handbook, docs);
  const index = book.docs.findIndex((d) => d.slug === slug);
  if (index < 0) return null;
  const chapterIndex = book.chapters.findIndex((c) => c.id === found.chapter.id);
  const item = (d: DocMeta | undefined) => (d ? { slug: d.slug, title: d.shortTitle ?? d.title } : null);
  return {
    book, index, chapterIndex, slug,
    chapter: book.chapters[chapterIndex]!,
    nav: { heading: found.handbook.title, prev: item(book.docs[index - 1]), next: item(book.docs[index + 1]) },
  };
}

export type ResolvedHandbook = ReturnType<typeof resolveHandbook>;
export type HandbookPosition = NonNullable<ReturnType<typeof handbookPosition>>;
