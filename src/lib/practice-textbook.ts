import catalog from '../../config/content-series.json';
import type { DocMeta } from '@/lib/docs';

type Outline = {
  entry?: { hubItem?: string };
  sections: readonly {
    title: string;
    items: readonly { id: string; paths?: readonly string[] }[];
  }[];
};

type Lesson = { slug: string; title: string; subtitle?: string | undefined };
type Chapter = { anchor: string; title: string; items: Lesson[] };
const municipal = catalog.series.find((series) => series.id === 'municipal-civil-engineer');

// 企画の 1 項目が複数記事に分かれることがある。計画名や資料はページへ渡さない。
export function municipalTextbook(docs: readonly DocMeta[], series: Outline | undefined = municipal) {
  if (!series) return null;
  const available = new Map(docs.filter((doc) => doc.published === true && !doc.hideFromCategory)
    .map((doc) => [doc.slug, doc]));
  const chapters: Chapter[] = [];
  let hub: Lesson | undefined;
  for (const section of series.sections) {
    const items: Lesson[] = [];
    for (const item of section.items) {
      for (const path of item.paths ?? []) {
        const suffix = /^content\/site\/civil-practice\/([^/]+)\/article\.mdx$/.exec(path)?.[1];
        if (!suffix) continue;
        const doc = available.get(`civil-practice-${suffix}`);
        if (!doc) continue;
        available.delete(doc.slug);
        const lesson = { slug: doc.slug, title: doc.shortTitle ?? doc.title, subtitle: doc.subtitle };
        if (item.id === series.entry?.hubItem && path === item.paths?.[0]) hub = lesson;
        items.push(lesson);
      }
    }
    const first = section.items[0];
    if (first && items.length) chapters.push({ anchor: `chapter-${first.id.toLowerCase()}`, title: section.title, items });
  }
  if (!hub) return null;
  return { hub, chapters, lessons: chapters.flatMap((chapter) => chapter.items) };
}

export function practicePosition(category: string | undefined, slug: string, docs: readonly DocMeta[]) {
  if (category !== 'civil-practice') return null;
  const book = municipalTextbook(docs);
  if (!book) return null;
  const index = book.lessons.findIndex((doc) => doc.slug === slug);
  const lesson = book.lessons[index];
  if (!lesson) return null;
  const chapterIndex = book.chapters.findIndex((chapter) => chapter.items.includes(lesson));
  const chapter = book.chapters[chapterIndex]!;
  return {
    book, chapter, lesson, index, chapterIndex,
    nav: {
      heading: '土木公務員の実務テキスト',
      prev: book.lessons[index - 1] ?? null,
      next: book.lessons[index + 1] ?? null,
    },
  };
}

export type PracticePosition = NonNullable<ReturnType<typeof practicePosition>>;
