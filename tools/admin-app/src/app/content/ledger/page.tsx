import Link from 'next/link';
import { DetailList, DetailSheet, StatusBadge } from '@/components/admin';
import { ListPage, type ListColumns, type ListRow } from '@/components/list-page';
import { channelById, type AdminChannelId } from '@/lib/channel-registry';
import { loadLedgerView, type LedgerRow } from '@/lib/ledger';
import { attentionRank, ctaDrift, DETAIL_STATES, drift, inState, jst, STATES } from '@/lib/ledger-status';
import { ATTENTION } from '@/lib/list-view';
import { datasetPath } from '../../../../../../scripts/lib/datasets.mjs';
import { DriftBadge } from './drift-badge';
import { yen } from '@/lib/format';

export const dynamic = 'force-dynamic';

/**
 * コンテンツ台帳（DN-0438）。1 行 = 1 制作物（note の記事・マガジン、ココナラの出品、Kindle の本）を、
 * テーマ × 資格 × チャネル × 状態で絞る。最初は要対応（attentionRank が 0〜2）だけを出す。サイドメニューの「資格・テーマ別」「チャネル別」の行き先。
 * note の記事・導線・ココナラの照合は索引（npm run content-ledger）だけを読む。状態の判定は lib/ledger-status.ts。
 */

type Query = { t?: string; q?: string; c?: string; s?: string; cv?: string };
const NO_THEME = '__none';
const NO_COVER = '__none';

const SALES_SOURCE: Record<string, string> = { note: 'note.sales', coconala: 'coconala.orders', kindle: 'kdp.royalties' };

/** 売れる状態になったことのない行（無料の note・下書きのココナラ・KDP に出していない本）は販売を数えない */
function sellable(r: LedgerRow): boolean {
  if (r.sales) return true;
  if (r.channel === 'note') return r.price !== '無料';
  return r.published || r.ended;
}

/**
 * 販売列。note＝販売額、ココナラ＝納品済み・完了の受注、Kindle＝受取（件数は記録に無い）。
 * 記録を読めないときは 0 件ではなく「?」
 */
function SalesCell({ r, salesOk }: { r: LedgerRow; salesOk: Record<string, boolean> }) {
  if (!sellable(r)) return <>—</>;
  if (!salesOk[r.channel]) return <StatusBadge tone="bad" title={`${datasetPath(SALES_SOURCE[r.channel] ?? 'note.sales')} を読めない`}>?</StatusBadge>;
  if (!r.sales) return <span className="text-muted-foreground">0</span>;
  return (
    <span className="text-foreground" title={`最後に売れた${r.channel === 'kindle' ? '月' : '日'} ${r.sales.lastDate}`}>
      {r.sales.count != null ? `${r.sales.count} 件 ` : '受取 '}{yen(r.sales.revenue)}
    </span>
  );
}

function href(q: Query, patch: Partial<Query>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...q, ...patch })) if (v) params.set(k, v);
  const s = params.toString();
  return s ? `/content/ledger?${s}` : '/content/ledger';
}

const COLUMNS: ListColumns = [
  { key: 'title', label: 'タイトル', wrap: true },
  { key: 'qualification', label: '資格' },
  { key: 'kind', label: 'チャネル' },
  { key: 'price', label: '価格' },
  { key: 'stage', label: '状態' },
];

/** 切り替えに常に出す状態。ほか（ずれあり・止まっている・細目）は「要対応の内訳」で選ぶ */
const VIEW_STATES = ['published', 'unpublished', 'ended'];
const EXTRA_STATES = [...STATES.filter((s) => !VIEW_STATES.includes(s.key)), ...DETAIL_STATES];

/** 要対応の行に添える理由。判定は lib/ledger-status.ts の attentionRank */
function attentionLabel(r: LedgerRow, rank: number): { label: string; tone: 'warn' | 'bad' } | null {
  if (r.sync?.status === 'blocked') return { label: '止まっている', tone: 'bad' };
  if (rank === 0) return { label: ctaDrift(r).state === 'drift' && !inState(r, 'ready') ? '導線ずれ' : 'ずれあり', tone: 'warn' };
  return rank === 1 ? { label: '未分類', tone: 'warn' } : null;
}

export default async function LedgerPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || null;
  const theme = one(sp.t);
  const channel = one(sp.c);
  const state = one(sp.s);
  const cover = one(sp.cv);
  const qual = one(sp.q);
  const now: Query = { t: theme ?? undefined, q: qual ?? undefined, c: channel ?? undefined, s: state ?? undefined, cv: cover ?? undefined };

  const view = loadLedgerView();
  // 問題のある行を上に（ずれ・止まっている → 未分類 → 人が動く番）。同じ優先の中は元の並びのまま
  const all = view.rows.map((r, i) => ({ r, i, rank: attentionRank(r) })).sort((a, b) => a.rank - b.rank || a.i - b.i);

  const matchTheme = (r: LedgerRow) => !theme || (theme === NO_THEME ? r.themes.length === 0 : r.themes.includes(theme));
  const matchQual = (r: LedgerRow) => !qual || (qual === NO_THEME ? !r.qualification : r.qualification === qual);
  const matchChannel = (r: LedgerRow) => !channel || r.channel === channel;
  const matchCover = (r: LedgerRow) => !cover || (r.channel === 'note' && r.kind === '記事' && (cover === NO_COVER ? !r.coverCategory : r.coverCategory === cover));

  const rows = all.filter(({ r }) => matchTheme(r) && matchQual(r) && matchChannel(r) && matchCover(r));

  const channelLabel = new Map(view.channels.map((c) => [c.id, c.label]));
  const blockerLabel = (id: string | null) => (id ? view.blockers[id]?.label ?? id : undefined);
  const extra = EXTRA_STATES.find((s) => s.key === state) ?? null;

  const tableRows: ListRow[] = rows.map(({ r, rank }) => {
    const themes = r.themes.length ? r.themes.map((t) => view.themeLabel(t)).join('・') : '未分類';
    const coverLabel = r.channel !== 'note' || r.kind !== '記事' ? '—' : r.coverCategory ? view.coverCategoryLabel(r.coverCategory) : '未分類';
    const body = drift(r, 'body', blockerLabel);
    const image = drift(r, 'cover', blockerLabel);
    const cta = ctaDrift(r);
    const stageLabel = r.detail?.label ?? r.stageLabel;
    const kind = `${channelLabel.get(r.channel) ?? r.channel}・${r.kind}`;
    const qualification = r.qualification ? view.qualificationLabel(r.qualification) : null;
    // 終了した商品（ココナラのアーカイブ済み）は「終了」「すべて」だけに出す
    const why = r.ended ? null : attentionLabel(r, rank);
    return {
      id: r.key,
      views: r.ended ? ['ended'] : [
        ...(rank < 3 ? [ATTENTION] : []),
        r.published ? 'published' : 'unpublished',
        ...(extra && inState(r, extra.key) ? [extra.key] : []),
      ],
      values: { title: r.magazine ? `${r.title} ${r.magazine}` : r.title, qualification, kind, price: r.price ?? null, stage: stageLabel },
      cells: {
        title: (
          <DetailSheet trigger={r.title} title={r.title} description={r.path ?? r.key}>
            <DetailList
              items={[
                { label: 'チャネル', value: kind },
                { label: 'テーマ', value: themes },
                { label: 'カバー分類', value: coverLabel === '—' ? null : coverLabel },
                { label: '収録マガジン', value: r.magazine },
                { label: '販売（累計）', value: <SalesCell r={r} salesOk={view.salesOk} /> },
                { label: '本文', value: body.state === 'none' ? null : <><DriftBadge {...body} /> {body.why}</> },
                { label: '画像', value: image.state === 'none' ? null : <><DriftBadge {...image} /> {image.why}</> },
                { label: '導線', value: cta.state === 'none' ? null : <><DriftBadge {...cta} /> {cta.why}</> },
                { label: '価格のずれ', value: r.live?.price.length ? r.live.price.join(' / ') : null },
                { label: '価格の履歴', value: r.priceHistory.length ? <ul className="text-xs">{r.priceHistory.map((h) => <li key={h}>{h}</li>)}</ul> : null },
                { label: '詳細', value: r.detailHref ? <Link href={r.detailHref}>開く</Link> : null },
                { label: '公開ページ', value: r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer">開く</a> : null },
              ]}
            />
          </DetailSheet>
        ),
        qualification: qualification ?? (r.kind === '記事' ? <>—</> : <StatusBadge tone="warn">未分類</StatusBadge>),
        price: (
          <span>
            {r.price ?? '—'}
            {r.live?.price.length ? <> <StatusBadge tone="warn">ずれ</StatusBadge></> : null}
          </span>
        ),
        stage: (
          <span className="flex flex-wrap gap-1">
            <StatusBadge tone={r.published ? 'good' : r.detail?.attention ? 'warn' : 'neutral'}>{stageLabel}</StatusBadge>
            {why ? <StatusBadge tone={why.tone}>{why.label}</StatusBadge> : null}
          </span>
        ),
      },
    };
  });

  // 選択肢の件数は「自分以外の絞り込みを適用した後」で数える（終了した商品は数えない）
  const select = (label: string, param: 't' | 'q' | 'c' | 'cv', active: string | null, scope: LedgerRow[], keysOf: (r: LedgerRow) => string[], name: (k: string) => string) => {
    const counts = new Map<string, number>();
    for (const r of scope) for (const k of keysOf(r)) counts.set(k, (counts.get(k) ?? 0) + 1);
    if (active && !counts.has(active)) counts.set(active, 0);
    return {
      label,
      options: [
        { label: 'すべて', href: href(now, { [param]: undefined }), active: !active },
        ...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([key, count]) => ({ label: name(key), count, href: href(now, { [param]: key }), active: active === key })),
      ],
    };
  };
  const open = view.rows.filter((r) => !r.ended);
  const selects = [
    select('資格', 'q', qual, open.filter((r) => matchTheme(r) && matchChannel(r) && matchCover(r)), (r) => [r.qualification ?? NO_THEME], (k) => (k === NO_THEME ? '未分類' : view.qualificationLabel(k))),
    select('チャネル', 'c', channel, open.filter((r) => matchTheme(r) && matchQual(r) && matchCover(r)), (r) => [r.channel], (k) => channelLabel.get(k as AdminChannelId) ?? k),
    select('テーマ', 't', theme, open.filter((r) => matchQual(r) && matchChannel(r) && matchCover(r)), (r) => (r.themes.length ? r.themes : [NO_THEME]), (k) => (k === NO_THEME ? '未分類' : view.themeLabel(k))),
    ...(channel === 'note' || cover
      ? [select('カバー分類', 'cv', cover, open.filter((r) => matchTheme(r) && matchQual(r) && matchChannel(r) && r.channel === 'note' && r.kind === '記事'), (r) => [r.coverCategory ?? NO_COVER], (k) => (k === NO_COVER ? '未分類' : view.coverCategoryLabel(k)))]
      : []),
    {
      label: '要対応の内訳',
      options: [
        { label: '—', href: href(now, { s: undefined }), active: !extra },
        ...EXTRA_STATES.map((s) => ({ label: s.label, count: rows.filter(({ r }) => !r.ended && inState(r, s.key)).length, href: href(now, { s: s.key }), active: state === s.key })),
      ],
    },
  ];

  const unmatched = view.unmatchedSales.reduce((a, u) => a + u.count, 0);
  const indexStale = view.index.generatedAt ? Date.now() - Date.parse(view.index.generatedAt) > 6 * 3_600_000 : false;
  const problems = [
    !view.index.ok && 'note の記事の一覧を作れていない（記事は出していない）',
    view.index.ok && indexStale && !view.index.refreshing && `一覧が古い（${jst(view.index.generatedAt)}）`,
    ...view.sourceErrors.map((e) => `${channelLabel.get(e.channel) ?? e.channel} の記録を読めない`),
    unmatched > 0 && `記事の販売 ${unmatched} 件がどの原稿か分からない`,
    view.unmatchedCoconalaOrders > 0 && `ココナラの受注 ${view.unmatchedCoconalaOrders} 件がどの出品か分からない`,
  ].filter((x): x is string => Boolean(x));

  const title = [theme ? (theme === NO_THEME ? '未分類' : view.themeLabel(theme)) : null, qual && !theme ? view.qualificationLabel(qual === NO_THEME ? null : qual) : null, channel ? channelLabel.get(channel as AdminChannelId) : null, cover ? view.coverCategoryLabel(cover === NO_COVER ? null : cover) : null]
    .filter(Boolean).join(' × ');
  const links = [
    ...(channel ? channelById(channel as AdminChannelId)?.tabs ?? [] : []).map((t) => ({ label: t.label, href: t.href })),
    ...(theme && view.lineupQualifications.has(theme.split(':')[0]!) ? [{ label: '商品ラインナップ', href: `/content/lineup?q=${theme.split(':')[0]}` }] : []),
  ];

  return (
    <ListPage
      title={title ? `コンテンツ台帳：${title}` : 'コンテンツ台帳'}
      links={links}
      href={(v) => href(now, { s: v })}
      view={state ?? undefined}
      selects={selects}
      model={{
        columns: COLUMNS,
        rows: tableRows,
        views: [
          { id: 'published', label: '公開' },
          { id: 'unpublished', label: '未公開' },
          { id: 'ended', label: '終了' },
          ...(extra ? [{ id: extra.key, label: extra.label }] : []),
        ],
        attention: { checked: `${jst(view.index.generatedAt)} の時点で確認${view.index.refreshing ? '（作り直し中）' : ''}`, problems },
        search: 'タイトル・資格で絞り込む',
      }}
    />
  );
}
