import { DetailList, DetailSheet, StatusBadge, type Tone } from '@/components/admin';
import type { ListColumns, ListModel, ListRow } from '@/components/list-page';
import { yen } from '@/lib/format';
import { readCatalog } from '../../../../scripts/lib/coconala-catalog.mjs';

const COLUMNS: ListColumns = [
  { key: 'title', label: '出品', wrap: true },
  { key: 'price', label: '価格', num: true },
  { key: 'status', label: '状態' },
];

type Listing = { title: string; shortTitle?: string; status: string; priceYen?: number; serviceUrl?: string; pauseReason?: string };

const STATUS: Record<string, { view: string; tone: Tone }> = {
  出品中: { view: 'open', tone: 'good' },
  休止: { view: 'paused', tone: 'warn' },
  終了: { view: 'ended', tone: 'neutral' },
  下書き: { view: 'draft', tone: 'neutral' },
  審査中: { view: 'review', tone: 'warn' },
};
const LABEL: Record<string, string> = { listed: '出品中', published: '出品中', paused: '休止', draft: '下書き', review: '審査中' };

/** 販売状態のココナラ。要対応を決める記録が無いので、最初に出品中を出す */
export function coconalaList(): ListModel {
  const rows = Object.entries(readCatalog() as Record<string, Listing>).map(([id, v]): ListRow => {
    const title = v.shortTitle ?? v.title;
    const status = v.pauseReason === 'retired' ? '終了' : (LABEL[v.status] ?? v.status);
    const s = STATUS[status];
    return {
      id,
      views: s ? [s.view] : [],
      values: { title, price: v.priceYen || null, status },
      cells: {
        title: (
          <DetailSheet trigger={title} title={title} description={id}>
            <DetailList
              items={[
                { label: 'ココナラ', value: v.serviceUrl ? <a href={v.serviceUrl} target="_blank" rel="noreferrer">開く</a> : null },
                { label: '題名', value: v.title },
              ]}
            />
          </DetailSheet>
        ),
        price: v.priceYen ? yen(v.priceYen) : '—',
        status: <StatusBadge tone={s?.tone ?? 'info'}>{status}</StatusBadge>,
      },
    };
  });
  return {
    columns: COLUMNS,
    rows,
    views: Object.entries(STATUS).map(([label, { view }]) => ({ id: view, label })),
    search: '出品名で絞り込む',
  };
}
