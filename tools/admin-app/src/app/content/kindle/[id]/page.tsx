import Link from 'next/link';
import { notFound } from 'next/navigation';
import { PageHead } from '@/components/ui';
import { loadKindlePreview } from '@/lib/kindle';
import { StatusBadge } from '@/components/admin';
import { jstDateTime } from '@/lib/format';
import { kindleStatusToStage, STAGE_LABELS, stageDetail } from '../../../../../../../scripts/lib/content-lifecycle.mjs';

export const dynamic = 'force-dynamic';

/**
 * /content/kindle/<id> — 提出前の目視確認用に、表紙と EPUB のページ画像を並べる。
 * 画像は node scripts/build/render-kindle-preview.mjs --id <id> が .tmp/kindle-preview/<id>/ に出す。
 */
export default async function KindlePreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = loadKindlePreview(decodeURIComponent(id));
  if (!v) notFound();

  return (
    <>
      <PageHead title={v.title} />
      <p className="mb-4 flex items-center gap-2">
        <Link href="/content/kindle">← Kindle</Link>
        <StatusBadge tone="neutral">{stageDetail('kindle', v.status)?.label ?? STAGE_LABELS[kindleStatusToStage(v.status) as keyof typeof STAGE_LABELS] ?? v.status}</StatusBadge>
        {v.pages && <span className="text-xs text-muted-foreground">{v.pages.length} ページ・{jstDateTime(v.generatedAt, { short: true })}</span>}
      </p>

      {v.matchesEpub === false && (
        <p className="project-warning-text mb-4 text-sm">本の中身を直した後の画像ではありません（古い画像です）</p>
      )}
      {!v.pages && (
        <p className="mb-4 text-sm text-muted-foreground">ページの画像はまだありません</p>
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
            <figcaption className="text-xs text-muted-foreground">{i + 1}</figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}
