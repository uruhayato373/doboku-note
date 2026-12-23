import Link from 'next/link';
import type { DocMeta } from '@/lib/docs';
import { handbookPath, type HandbookPosition, type ResolvedHandbook } from '@/lib/practice-handbook';
import { getPublicDocPath } from '@/lib/content-routes';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import LinkRow, { LinkRowList } from '@/components/ui/LinkRow/LinkRow';

const titleOf = (doc: DocMeta) => doc.shortTitle ?? doc.title;
const track = (placement: string) => ({ 'data-cta': 'nav', 'data-cta-label': 'practice-handbook', 'data-cta-placement': placement }) as const;

/** 手引きの目次。今の章だけ開き、ほかの章は題名で並べる（JS なしの開閉・リンクは閉じていても HTML にある） */
function HandbookToc({ position, placement }: { position: HandbookPosition; placement: string }) {
  const { book, chapter, slug } = position;
  return (
    <ol className="divide-y divide-(--rule-soft)">
      {book.chapters.map((c, i) => (
        <li key={c.id}>
          <Disclosure
            variant="plain"
            open={c.id === chapter.id}
            summaryClassName="gap-2 py-2 text-sm"
            summary={
              <span className={`flex gap-2 ${c.id === chapter.id ? 'font-bold text-(--ink)' : 'text-(--ink-body)'}`}>
                <span className="tabular-nums text-(--accent)">{i + 1}</span>{c.title}
              </span>
            }
          >
            <ul className="mb-3 ml-1 border-l border-(--rule-soft) dark:border-(--rule-soft)">
              {c.docs.map((doc) => doc.slug === slug ? (
                <li key={doc.slug} aria-current="page" className="-ml-px border-l-2 border-(--accent) bg-(--accent-fill) px-3 py-2 text-sm font-bold text-(--ink) dark:border-(--accent)">
                  {titleOf(doc)}
                </li>
              ) : (
                <li key={doc.slug}>
                  <Link {...track(placement)} prefetch={false} href={getPublicDocPath(doc.slug)}
                    className="focus-ring block px-3 py-2 text-sm text-(--ink-body) hover:text-(--accent) hover:underline">{titleOf(doc)}</Link>
                </li>
              ))}
              {c.laws.map((law) => (
                <li key={law.slug}>
                  <Link {...track(placement)} prefetch={false} href={getPublicDocPath(law.slug)}
                    className="focus-ring block px-3 py-2 text-px-13 text-(--ink-muted) hover:text-(--accent) hover:underline">法令 {titleOf(law)}</Link>
                </li>
              ))}
            </ul>
          </Disclosure>
        </li>
      ))}
    </ol>
  );
}

/** 広い画面（1400px 以上）の左の列。スクロールしても現在地が見える */
export function HandbookRail({ position }: { position: HandbookPosition }) {
  const { handbook } = position.book;
  return (
    <nav aria-label={`${handbook.title}の目次`} className="sticky top-6">
      <Link {...track('rail-title')} prefetch={false} href={handbookPath(handbook)}
        className="focus-ring mb-2 block border-b-2 border-(--accent) pb-2 font-bold text-(--ink) hover:text-(--accent) dark:border-(--accent)">
        {handbook.title}
      </Link>
      <HandbookToc position={position} placement="rail" />
    </nav>
  );
}

/** 1400px 未満で本文の前に置く、折りたたみの目次と現在地 */
export function HandbookGuide({ position }: { position: HandbookPosition }) {
  const { book, chapter, chapterIndex, index } = position;
  return (
    <nav aria-label={`${book.handbook.title}の目次`} className="mb-6 handbook:hidden">
      <Disclosure
        summary={
          <span className="block">
            <span className="block text-sm font-bold text-(--ink)">{book.handbook.title}</span>
            <span className="block text-px-13 text-(--ink-muted)">第{chapterIndex + 1}章 {chapter.title}</span>
          </span>
        }
        meta={<span className="text-px-13 tabular-nums text-(--ink-muted)">{index + 1} / {book.docs.length}</span>}
      >
        <div className="border-t border-(--rule-soft) px-4 pb-3 dark:border-(--rule-soft)">
          <HandbookToc position={position} placement="guide" />
          <Link {...track('guide-title')} prefetch={false} href={handbookPath(book.handbook)}
            className="focus-ring mt-2 inline-flex min-h-11 items-center text-sm font-bold text-(--accent) hover:underline">手引きの全体を見る</Link>
        </div>
      </Disclosure>
    </nav>
  );
}

/** 法令と実務演習の一覧（章の付け足し） */
function ChapterExtras({ laws, drills, placement }: { laws: readonly DocMeta[]; drills: readonly DocMeta[]; placement: string }) {
  if (laws.length + drills.length === 0) return null;
  const row = (doc: DocMeta, eyebrow: string) => (
    <LinkRow key={doc.slug} href={getPublicDocPath(doc.slug)} title={titleOf(doc)} eyebrow={eyebrow} tone="ink" data={track(placement)} />
  );
  return (
    <LinkRowList framed columns={laws.length + drills.length > 1 ? 2 : 1} className="mt-3">
      {laws.map((doc) => row(doc, '根拠の法令'))}
      {drills.map((doc) => row(doc, '実務演習'))}
    </LinkRowList>
  );
}

/** 本文の後。今の章の法令と演習、手引きの目次へ戻る道（次の記事は記事末の前後カードが担う） */
export function HandbookEnd({ position }: { position: HandbookPosition }) {
  const { book, chapter, slug } = position;
  return (
    <section aria-label="この章の法令と演習" className="mt-8 border-t border-(--rule-soft) pt-6 dark:border-(--rule-soft)">
      <h2 className="font-bold text-(--ink)">「{chapter.title}」の法令と演習</h2>
      <ChapterExtras laws={chapter.laws} drills={chapter.drills.filter((d) => d.slug !== slug)} placement="chapter-end" />
      <Link {...track('chapter-return')} prefetch={false} href={`${handbookPath(book.handbook)}#${chapter.id}`}
        className="focus-ring mt-3 inline-flex min-h-11 items-center text-sm font-bold text-(--accent) hover:underline">
        {book.handbook.title}の目次へ戻る
      </Link>
    </section>
  );
}

/** 手引きのトップの章の並び */
export function HandbookChapters({ book }: { book: ResolvedHandbook }) {
  return (
    <div className="divide-y divide-(--rule-soft)">
      {book.chapters.map((c, i) => (
        <section key={c.id} id={c.id} className="scroll-mt-6 py-8">
          <h2 className="font-serif text-px-21 font-bold text-(--ink)">
            <span className="mr-3 tabular-nums text-(--accent)">{i + 1}</span>{c.title}
          </h2>
          <p className="mt-1 text-px-15 leading-[1.8] text-(--ink-body)">{c.summary}</p>
          <LinkRowList framed className="mt-4">
            {c.docs.map((doc) => (
              <LinkRow key={doc.slug} href={getPublicDocPath(doc.slug)} title={titleOf(doc)} description={doc.subtitle} tone="ink" headingLevel="h3" data={track('contents')} />
            ))}
          </LinkRowList>
          <ChapterExtras laws={c.laws} drills={c.drills} placement="contents-extra" />
        </section>
      ))}
    </div>
  );
}
