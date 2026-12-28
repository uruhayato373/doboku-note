import { existsSync } from 'node:fs';
import { notFound } from 'next/navigation';
import { DetailSheet, DetailText, KeyValueTable, ScreenTabs, StatusBadge } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { loadLedgerView, readApprovedThumbs } from '@/lib/ledger';
import { jstDateTime, yen } from '@/lib/format';
import { repoPath } from '@/lib/repo-root';
import { readCatalogFromProducts as readCatalog, readListings } from '../../../../../../../../scripts/lib/coconala-catalog.mjs';

export const dynamic = 'force-dynamic';

/**
 * /content/ledger/coconala/<id> — ココナラの 1 サービスの正本を 1 画面で見る（DN-0438）。
 * 正本は 3 ファイルに分かれている（カタログ＝価格と状態、listings＝本文とカテゴリ、承認済み画像）。ここは読むだけで、
 * 直すのは各ファイル → 公開は /coconala-publish（coconala-edit）。公開ページとの照合は索引（npm run content-ledger）の結果。
 */

type Catalog = Record<string, { id: string; status: string; serviceUrl: string; priceYen: number | null; title: string; shortTitle: string | null; listedAt?: string; pauseReason: string | null }>;
type Listing = {
  category?: { _labels?: string };
  catchphrase?: string;
  deliveryDays?: number;
  purchaseNote?: string;
  body?: string;
  faq?: { q: string; a: string }[];
  options?: { title: string; priceYen: number; deliveryDays?: number }[];
};

export default async function CoconalaDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: raw } = await params;
  const id = decodeURIComponent(raw);
  const s = (readCatalog() as Catalog)[id];
  if (!s) notFound();
  const l = ((readListings() as Record<string, Listing>)[id] ?? {}) as Listing;
  const thumb = readApprovedThumbs()[id] ?? null;
  const thumbRel = thumb?.path.replace(/^content\/coconala\/assets\//, '') ?? null;
  const thumbLocal = thumb ? existsSync(repoPath(...thumb.path.split('/'))) : false;
  const row = loadLedgerView().rows.find((r) => r.key === `coconala-product:${id}`);
  const live = row?.live ?? null;
  const issues = live ? [...live.sale, ...live.text, ...live.price] : [];
  const bodyChars = (l.body ?? '').length;
  const state = row?.detail?.label ?? row?.stageLabel ?? s.status;

  return (
    <>
      <PageHead title={s.shortTitle ?? s.title} />
      <Stack>
        <ScreenTabs tabs={[]} links={[
          { label: 'ココナラの台帳', href: '/content/ledger?c=coconala' },
          ...(s.serviceUrl ? [{ label: '公開ページ', href: s.serviceUrl }] : []),
        ]} />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusBadge tone="neutral">{state}</StatusBadge>
          {!live ? <span>出品中ではない</span>
            : !live.checkedAt ? <span>公開ページとはまだ照合していない</span>
            : issues.length === 0 ? <><StatusBadge tone="good">公開ページと一致</StatusBadge><span className="text-muted-foreground">{jstDateTime(live.checkedAt, { short: true })}</span></>
            : <StatusBadge tone="warn">公開ページと違う {issues.length} 件</StatusBadge>}
          {live?.image ? <StatusBadge tone="warn">画像を確認</StatusBadge> : null}
          {issues.length || live?.image ? (
            <DetailSheet trigger="違いの内容" title="公開ページとの違い">
              <DetailText title="違い" items={issues} />
              <DetailText title="画像" items={[live?.image]} />
            </DetailSheet>
          ) : null}
          <DetailSheet trigger="本文を読む" title={s.title} description={s.id}>
            <DetailText title={`本文（${bodyChars} 字）`} items={[l.body]} />
            <DetailText title="購入にあたってのお願い" items={[l.purchaseNote]} />
          </DetailSheet>
        </div>

        <Section title="出品の内容">
          <KeyValueTable
            items={[
              { label: 'タイトル', value: s.title },
              { label: 'キャッチコピー', value: l.catchphrase ?? '—' },
              { label: '価格', value: yen(s.priceYen) },
              { label: 'オプション', value: l.options?.length ? l.options.map((o) => `${o.title}（+${yen(o.priceYen)}）`).join(' / ') : '—' },
              { label: 'お届け日数', value: l.deliveryDays != null ? `${l.deliveryDays} 日` : '—' },
              { label: 'カテゴリ', value: l.category?._labels ?? '—' },
              { label: '出品日', value: s.listedAt ?? '—' },
            ]}
          />
        </Section>

        <Section title="商品画像">
          {thumb && thumbLocal && thumbRel ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/media/coconala/${thumbRel}`} alt="承認済みの商品画像" className="w-full max-w-sm border" />
          ) : null}
          <p className="m-0 text-xs">{thumb ? (thumbLocal ? '承認済み' : '承認済み（手元に無い）') : '承認済みの画像なし'}</p>
        </Section>
      </Stack>
    </>
  );
}
