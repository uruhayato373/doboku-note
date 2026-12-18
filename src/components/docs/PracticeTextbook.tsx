import Link from 'next/link';
import type { PracticePosition } from '@/lib/practice-textbook';
import { getPublicDocPath } from '@/lib/content-routes';

const number = (n: number) => String(n).padStart(2, '0');
const track = { 'data-cta': 'nav', 'data-cta-label': 'practice-textbook' };

export function PracticeGuide({ position }: { position: PracticePosition }) {
  const { book, chapter, chapterIndex, lesson, index, nav } = position;
  if (lesson !== book.hub) {
    return (
      <nav aria-label={nav.heading} className="mb-6 border-l-2 border-(--accent) dark:border-(--accent) pl-4 text-sm">
        <Link {...track} data-cta-placement="chapter-return" prefetch={false}
          href={`${getPublicDocPath(book.hub.slug)}#${chapter.anchor}`}
          className="font-bold text-(--accent) hover:underline">{nav.heading}の目次へ</Link>
        <div className="mt-1 text-(--ink-body)">
          第{chapterIndex + 1}章 {chapter.title}
          <span className="ml-3 inline-block text-(--ink-muted) tabular-nums">{index + 1} / {book.lessons.length} 記事</span>
        </div>
      </nav>
    );
  }
  return (
    <nav id="practice-chapters" aria-label="業務から章を選ぶ"
      className="mb-7 scroll-mt-4 border-y border-(--rule-soft) dark:border-(--rule-soft) py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex flex-wrap gap-x-5 gap-y-2 font-bold text-(--accent)">
          <a href="#シリーズの地図" className="hover:underline">全記事の目次 ↓</a>
          <a href="#配属先から入口を選ぶ" className="hover:underline">配属別の読み方 ↓</a>
        </div>
        <span className="text-sm text-(--ink-muted)">全{book.chapters.length}章 · {book.lessons.length}記事</span>
      </div>
      <ol className="mt-3 grid gap-x-4 sm:grid-cols-2">
        {book.chapters.map((part, i) => (
          <li key={part.anchor}>
            <a href={`#${part.anchor}`} className="flex min-h-11 items-center gap-3 text-sm text-(--ink) hover:underline">
              <span className="font-bold text-(--accent) tabular-nums">{number(i + 1)}</span>
              {part.title}
            </a>
          </li>
        ))}
      </ol>
      {nav.next && (
        <Link {...track} data-cta-placement="start" prefetch={false} href={getPublicDocPath(nav.next.slug)}
          className="mt-3 block rounded-card-inline bg-(--accent-fill) px-4 py-3 text-sm font-bold text-(--accent) hover:underline">
          順に読む {nav.next.title} →
        </Link>
      )}
    </nav>
  );
}

export function PracticeContents({ position }: { position: PracticePosition }) {
  const { book, nav, chapter, lesson } = position;
  if (lesson !== book.hub) {
    return (
      <Link {...track} data-cta-placement="chapter-end" prefetch={false}
        href={`${getPublicDocPath(book.hub.slug)}#${chapter.anchor}`}
        className="mt-6 block py-3 text-sm font-bold text-(--accent) hover:underline">
        ← 「{chapter.title}」の目次に戻る
      </Link>
    );
  }
  return (
    <nav aria-label={`${nav.heading}の目次`} className="mt-5 text-(--ink)">
      {book.chapters.map((part, i) => (
        <section key={part.anchor} id={part.anchor} className="mb-8 scroll-mt-4">
          <div className="flex items-baseline justify-between gap-2 border-b-2 border-(--accent) dark:border-(--accent) pb-2">
            <h3 className="font-bold text-lg">
              <span className="mr-3 inline-block text-sm text-(--accent)">第{i + 1}章</span>{part.title}
            </h3>
            <span className="shrink-0 text-sm text-(--ink-muted)">{part.items.length}記事</span>
          </div>
          <ol className="divide-y divide-(--rule-soft)">
            {part.items.map((item, j) => (
              <li key={item.slug}>
                {item === book.hub ? (
                  <span aria-current="page" className="flex gap-3 py-3 text-sm text-(--ink-muted)">
                    {number(j + 1)} {item.title}（このページ）
                  </span>
                ) : (
                  <Link {...track} data-cta-placement="contents" prefetch={false} href={getPublicDocPath(item.slug)}
                    className="group flex items-baseline gap-3 py-3 text-(--accent)">
                    <span className="text-sm tabular-nums">{number(j + 1)}</span>
                    <span className="grow">
                      <span className="font-bold group-hover:underline">{item.title}</span>
                      {item.subtitle && <span className="mt-1 block text-sm text-(--ink-body)">{item.subtitle}</span>}
                    </span>
                    <span aria-hidden="true">→</span>
                  </Link>
                )}
              </li>
            ))}
          </ol>
          <a href="#practice-chapters" className="block py-3 text-right text-sm text-(--accent) hover:underline">章を選び直す ↑</a>
        </section>
      ))}
    </nav>
  );
}
