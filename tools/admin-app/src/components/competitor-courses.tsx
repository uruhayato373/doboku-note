import Link from 'next/link';
import { DetailList, DetailSheet, DetailText, type DataTableColumn, type DataTableRow, type UpTo5 } from '@/components/admin';
import type { CourseRow } from '@/lib/competitors';
import { yen } from '@/lib/format';

export const COURSE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'label', label: '講座', wrap: true },
  { key: 'exams', label: '資格', wrap: true },
  { key: 'price', label: '最低価格', num: true },
  { key: 'terms', label: 'コースと条件', sortable: false },
  { key: 'source', label: '出典', sortable: false },
];

/** 講座の企業 1 社の行。entityId を渡すと講座名が 1 社ページへのリンクになる */
export function courseRow(r: CourseRow, examLabels: Record<string, string>, entityId?: string): DataTableRow {
  const exams = r.exams.map((e) => examLabels[e] ?? e).join('・');
  const price = Math.min(...r.offers.map((o) => o.priceYen));
  return {
    id: r.handle,
    values: { label: r.label, exams, price, terms: null, source: null },
    cells: {
      ...(entityId ? { label: <Link href={`/strategy/competitors?entity=${encodeURIComponent(entityId)}`}>{r.label}</Link> } : {}),
      exams: <span className="text-xs">{exams}</span>,
      price: yen(price),
      terms: (
        <DetailSheet trigger={`${r.offers.length} コース`} title={r.label}>
          <DetailText title="コース" items={r.offers.map((o) => `${o.name} ${yen(o.priceYen)}${o.orMore ? '〜' : ''}`)} />
          <DetailList
            items={[
              { label: '範囲', value: r.scope ?? '記載なし' },
              { label: '合格時', value: r.onPass ?? '記載なし' },
              { label: '不合格時', value: r.onFail ?? '記載なし' },
            ]}
          />
        </DetailSheet>
      ),
      source: (
        <a href={r.sourceUrl} target="_blank" rel="noreferrer" className="text-xs">
          {r.sourceKind === 'official' ? '公式' : '比較記事'}
        </a>
      ),
    },
  };
}
