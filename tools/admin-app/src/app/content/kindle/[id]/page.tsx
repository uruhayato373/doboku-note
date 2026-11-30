import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/ui';
import { loadKindlePreview } from '@/lib/kindle';
import { StatusBadge } from '@/components/admin';
import { jstDateTime } from '@/lib/format';

export const dynamic = 'force-dynamic';

/**
 * /content/kindle/<id> — 提出前の目視確認用に、表紙と EPUB のページ画像を並べる。
 * 画像は npm run kindle-preview -- --id <id> が作って非公開 R2（kindle-preview）へ上げる。ここは /media/kindlepreview が R2 から返す。
 */
export default async function KindlePreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await loadKindlePreview(decodeURIComponent(id));
  if (!v) notFound();

  return (
    <>
      <PageHead title={v.title} />
      <p className="mb-4 flex items-center gap-2">
        <Link href="/content/kindle">← Kindle</Link>
        <StatusBadge tone="neutral">{v.status}</StatusBadge>
        {v.pages && <span className="text-xs text-muted-foreground">{v.pages.length} ページ・{jstDateTime(v.generatedAt, { short: true })}</span>}
      </p>

      {v.matchesEpub === false && (
        <p className="project-warning-text mb-4 text-sm">EPUB が更新されています（プレビューは古い）</p>
      )}
      {!v.pages && (
        <p className="mb-4 text-sm text-muted-foreground">プレビュー未生成</p>
      )}

      <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
        {v.coverUrl && (
          <figure className="m-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {/* 表紙は 5:8、本文のページは 3:4。同じ高さで並べるため、3:4 の枠に収める */}
            <img src={v.coverUrl} alt="表紙" className="aspect-[3/4] w-full border bg-muted object-contain" />
            <figcaption className="text-xs text-muted-foreground">表紙</figcaption>
          </figure>
        )}
        {v.pages?.map((p, i) => (
          <figure key={p.url} className="m-0">
            <a href={p.url} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`${i + 1} ページ`} loading="lazy" className="w-full border" />
            </a>
            <figcaption className="text-xs text-muted-foreground">{i + 1}・{p.item.split('/').pop()}</figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}
