import Link from 'next/link';
import { getArticleNotes } from '@/lib/standards-article-notes';

/**
 * 国交省版（正本）の条の見出しの下に出す「地方整備局との違い」の注記。
 * 局の版で文言が違う条・中国地方整備局が訂正・追加を差し込んだ条は局の版の該当の条へ案内し、
 * 国交省の HTML 版と PDF 版（全地方整備局版と同じ）で文言が違う条はその旨を書く。
 * 本文へは src/lib/standards-article-notes.ts の articlesWithNotes が示す条にだけ差し込む。
 */
export default function StandardArticleNotes({ number }: { number: string }) {
  const notes = getArticleNotes(number);
  if (notes.length === 0) return null;
  const regional = notes.filter((note) => note.kind === 'regional' || note.kind === 'amended');
  const variant = notes.find((note) => note.kind === 'variant');
  return (
    <aside data-standards-article-notes={number} className="not-prose my-3 rounded-card-sm border border-(--rule-soft) px-3 py-2 text-[13px] leading-[1.8] text-(--ink-body) dark:border-(--rule-soft)">
      {regional.length > 0 && (
        <p>
          <span className="font-bold text-(--ink)">地方整備局の版との違い：</span>
          {regional.map((note, index) => (
            'href' in note && (
              <span key={`${note.kind}-${note.agencyName}`}>
                {index > 0 && '・'}
                <Link href={note.href} data-cta="nav" data-cta-label="standards-regional-note" className="text-(--accent) underline underline-offset-4">
                  {note.agencyName}
                </Link>
                {note.kind === 'amended' ? '（訂正・追加あり）' : '（文言が違う）'}
              </span>
            )
          ))}
        </p>
      )}
      {variant && 'reason' in variant && (
        <p className={regional.length > 0 ? 'mt-1' : undefined}>
          <span className="font-bold text-(--ink)">国交省の PDF 版との違い：</span>
          この条は、国交省の HTML 版（このページ）と PDF 版（各地方整備局の版も同じ）で文言が一部違います。{variant.reason}
        </p>
      )}
    </aside>
  );
}
