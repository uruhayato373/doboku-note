import { DetailList, DetailSheet, StatusBadge } from '@/components/admin';
import type { ListColumns, ListModel, ListRow } from '@/components/list-page';
import { magazines } from '@/lib/content';
import { ATTENTION } from '@/lib/list-view';
import { membershipState, statusSnapshot, type MembershipRow } from '@/lib/note-status';

const COLUMNS: ListColumns = [
  { key: 'title', label: '商品', wrap: true },
  { key: 'price', label: '価格' },
  { key: 'articles', label: '収録', num: true },
  { key: 'status', label: '状態' },
];

const day = (iso: string | null) => (iso ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : '日付不明の記録');

/** 収録数の食い違い。照合していない軸があれば「問題なし」にしない */
function membershipIssue(r: MembershipRow | undefined): string | null {
  if (!r) return null;
  if (!r.ok) return '収録数が合わない';
  return r.liveCount == null ? 'note の収録数を未確認' : null;
}

/**
 * 販売状態の note。1 行＝1 商品（マガジン）。収録数の照合は check-magazine-membership の結果をそのまま使い、数え直さない。
 * 記事の公開状態のずれ（土曜の収集の記録）は、ずれのある記事だけ要対応の行にする。
 */
export function noteList(): ListModel {
  const m = membershipState();
  const s = statusSnapshot();
  const membership = new Map(m.rows.map((r) => [r.id, r]));

  const products = magazines().map((g): ListRow => {
    const r = membership.get(g.id);
    const issue = membershipIssue(r);
    const open = Boolean(g.published && g.noteUrl);
    const status = issue ?? (open ? '公開中' : '非公開');
    const title = g.title ?? g.id;
    return {
      id: g.id,
      views: [open ? 'open' : 'closed', ...(issue ? [ATTENTION] : [])],
      values: { title, price: g.priceStr?.split('（')[0] ?? null, articles: r ? r.expected : null, status },
      cells: {
        title: (
          <DetailSheet trigger={title} title={title} description={g.id}>
            <DetailList
              items={[
                { label: 'note', value: g.noteUrl ? <a href={g.noteUrl} target="_blank" rel="noopener noreferrer">開く</a> : null },
                { label: '価格', value: g.priceStr },
                { label: 'バッジ', value: g.badge },
                { label: '収録する本数', value: r?.expected },
                { label: '原稿の本数', value: r?.repoCount },
                { label: '商品説明の本数', value: r?.declared },
                { label: 'note の本数', value: r?.liveCount },
                { label: '食い違い', value: r && !r.ok ? r.detail || r.kind : null },
                { label: '注意', value: r?.descWarn },
              ]}
            />
          </DetailSheet>
        ),
        status: <StatusBadge tone={issue ? 'bad' : open ? 'good' : 'neutral'}>{status}</StatusBadge>,
      },
    };
  });

  const articles = [
    ...s.drift.map((a) => ({ rel: a.rel, issue: '公開済みだが原稿の記録が古い' })),
    ...s.warn.map((a) => ({ rel: a.rel, issue: '公開のはずが note で見られない' })),
    ...s.noLive.map((a) => ({ rel: a.rel, issue: 'note の状態を取れなかった' })),
  ].map(({ rel, issue }): ListRow => ({
    id: `article:${rel}`,
    views: [ATTENTION],
    values: { title: rel, price: null, articles: null, status: issue },
    cells: { status: <StatusBadge tone="warn">{issue}</StatusBadge> },
  }));

  const problems = [
    !m.ok && 'マガジンの収録数を照合できなかった',
    m.ok && !m.freshness.ok && `note の収録数の記録が使えない（${m.freshness.reason}）`,
    m.unclassified.length > 0 && `どの商品にも入らない記事の分類が ${m.unclassified.length} 種ある`,
    !s.ok && '記事の公開状態の記録を読めなかった',
    s.ok && s.stale && `記事の公開状態の記録が古い（${day(s.fetchedAt)}）`,
  ].filter((x): x is string => Boolean(x));

  return {
    columns: COLUMNS,
    rows: [...articles, ...products],
    views: [
      { id: 'open', label: '公開中' },
      { id: 'closed', label: '非公開' },
    ],
    attention: { checked: `マガジン ${m.rows.length} 件の収録数と、記事 ${s.inspected}/${s.tracked} 本の公開状態を確認（${day(s.fetchedAt)}）`, problems },
    search: '商品名で絞り込む',
  };
}
