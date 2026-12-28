import Link from 'next/link';
import { numCol, DetailSheet, DetailText, FilterBar, FilterChip, FilterSelect, TableBody, TableCell, TableFrame, TableHead, TableHeader, TableRow, StatusBadge, type Tone } from '@/components/admin';
import { Notice } from '@/components/list-page';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import UpcomingEvents from '@/components/UpcomingEvents';
import { loadLineupView, type LineupItem, type LineupRow } from '@/lib/lineup';

export const dynamic = 'force-dynamic';

const STAGE_ORDER = ['published', 'review', 'scheduled', 'draft', 'planned', 'retired', 'unknown'];

function stageTone(stage: string): Tone {
  if (stage === 'published') return 'good';
  if (stage === 'review' || stage === 'scheduled') return 'warn';
  if (stage === 'draft' || stage === 'planned') return 'neutral';
  if (stage === 'unknown') return 'bad';
  return 'info';
}

/**
 * /content/lineup — 商品ラインナップ（資格 × 試験区分 × チャネル）の read-only 画面。
 *
 * 一覧は販売中の件数だけで空きマス（未展開）を見せ、資格名から ?q=<資格id> の詳細（表紙つき・全件）へ進む。分類ルールは
 * `config/product-lineup.json`、判定は `scripts/lib/product-lineup.mjs`。
 * 価格・状態の変更や出品はしない（各チャネルのスキルの担当）。
 */
export default async function LineupPage({ searchParams }: { searchParams: Promise<{ retired?: string; q?: string }> }) {
  const { retired, q } = await searchParams;
  const showRetired = retired === '1';
  const view = loadLineupView();
  const { channels, unclassified, configErrors, sourceErrors } = view;
  // ?q=<資格id> ならその資格の詳細（表紙つき・全件）、無ければ一覧（販売中の件数だけ）
  const detail = q && view.rows.some((r) => r.qualificationId === q) ? q : null;
  const rows = detail ? view.rows.filter((r) => r.qualificationId === detail) : view.rows;
  const query = (extra: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = { q: detail, retired: showRetired ? '1' : null, ...extra };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return `/content/lineup${s ? `?${s}` : ''}`;
  };

  const visible = (items: LineupItem[]) =>
    items
      .filter((i) => showRetired || i.stage !== 'retired')
      .sort((a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage));

  return (
    <>
      <PageHead title={detail ? `商品ラインナップ：${rows[0]!.qualificationLabel}` : '商品ラインナップ'} />
      <Stack>
      <UpcomingEvents domain="product" />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <FilterSelect
          label="資格"
          options={[
            { label: 'すべて', href: query({ q: null }), active: !detail },
            ...view.rows.filter((r) => r.isFirstStage).map((r) => ({ label: r.qualificationLabel, href: query({ q: r.qualificationId }), active: detail === r.qualificationId })),
          ]}
        />
        <FilterBar className="mb-0!">
          <FilterChip href={query({ retired: null })} active={!showRetired}>販売中・準備中</FilterChip>
          <FilterChip href={query({ retired: '1' })} active={showRetired}>停止中も含む</FilterChip>
        </FilterBar>
        {unclassified.length > 0 && (
          <span className="inline-flex items-center gap-2 text-sm">
            <StatusBadge tone="warn">分類できない商品 {unclassified.length} 件</StatusBadge>
            <DetailSheet trigger="内訳" title="分類できない商品">
              <DetailText title="商品" items={unclassified.map((i) => `${channels.find((c) => c.id === i.channel)?.label ?? i.channel}: ${i.title}`)} />
            </DetailSheet>
          </span>
        )}
      </div>
      {sourceErrors.map((e) => (
        <Notice key={e.channel} tone="bad" label="確認できない">{channels.find((c) => c.id === e.channel)?.label ?? e.channel} の記録を読めません</Notice>
      ))}
      {configErrors.length > 0 && <Notice tone="bad" label="確認できない">分類の設定に直すところが {configErrors.length} 件あります</Notice>}

      <TableFrame>
        <TableHeader>
          <TableRow>
            {!detail && <TableHead>資格</TableHead>}
            <TableHead>区分</TableHead>
            {channels.map((c) => (
              <TableHead key={c.id}>{c.label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <LineupRowView key={row.key} row={row} channels={channels} visible={visible} detail={Boolean(detail)} href={query({ q: row.qualificationId })} />
          ))}
        </TableBody>
      </TableFrame>

      </Stack>
    </>
  );
}

function LineupRowView({
  row,
  channels,
  visible,
  detail,
  href,
}: {
  row: LineupRow;
  channels: { id: string; label: string }[];
  visible: (items: LineupItem[]) => LineupItem[];
  /** true: 表紙つきで全件（資格の詳細） / false: 販売中の件数だけ（一覧） */
  detail: boolean;
  href: string;
}) {
  return (
    <TableRow className="align-top">
      {row.isFirstStage && !detail && (
        <TableHead rowSpan={row.stageCount} scope="rowgroup" className="whitespace-nowrap">
          {detail ? row.qualificationLabel : <Link href={href}>{row.qualificationLabel}</Link>}
        </TableHead>
      )}
      <TableCell className="whitespace-nowrap">
        <div>{row.stageLabel}</div>
      </TableCell>
      {channels.map((c) => {
        const items = visible(row.byChannel[c.id] ?? []);
        const hasPublished = items.some((i) => i.stage === 'published');
        if (!detail) {
          const published = items.filter((i) => i.stage === 'published').length;
          const other = items.length - published;
          return (
            <TableCell key={c.id} className={numCol}>
              {published > 0 ? published : <span className="text-muted-foreground">未展開</span>}
              {other > 0 && <div className="text-[11px] text-muted-foreground">準備中 {other}</div>}
            </TableCell>
          );
        }
        return (
          <TableCell key={c.id} className="min-w-[200px] max-w-[260px] whitespace-normal">
            {!hasPublished && <div className="mb-1 text-sm text-muted-foreground">未展開</div>}
            <div className="flex flex-col gap-1.5">
              {items.map((i) => (
                <ItemTile key={i.id} item={i} />
              ))}
            </div>
          </TableCell>
        );
      })}
    </TableRow>
  );
}

function ItemTile({ item: i }: { item: LineupItem }) {
  const title = i.url ? (
    <a href={i.url} target="_blank" rel="noreferrer">
      {i.title}
    </a>
  ) : (
    i.title
  );
  return (
    <div className="flex items-start gap-2" title={i.note}>
      {i.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={i.coverUrl} alt="" width={48} loading="lazy" className="shrink-0 rounded-sm border border-border" />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-[27px] w-12 shrink-0 items-center justify-center rounded-sm border border-dashed border-border text-[10px] text-muted-foreground"
        >
          {i.platform ?? '表紙なし'}
        </span>
      )}
      <div className="min-w-0 text-sm leading-[1.35]">
        <div>{title}</div>
        <div className="text-muted-foreground">
          {i.price ?? '—'}
          {i.stage !== 'published' && (
            <>
              {' '}
              <StatusBadge tone={stageTone(i.stage)}>{i.stageLabel}</StatusBadge>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
