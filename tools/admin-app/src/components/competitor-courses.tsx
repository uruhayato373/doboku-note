import Link from 'next/link';
import type { DataTableColumn, DataTableRow } from '@/components/admin';
import type { CourseRow } from '@/lib/competitors';
import { yen } from '@/lib/format';

export const COURSE_COLUMNS: DataTableColumn[] = [
  { key: 'label', label: '講座', wrap: true },
  { key: 'exams', label: '資格', wrap: true },
  { key: 'price', label: '最低価格', num: true },
  { key: 'offers', label: 'コース', wrap: true, sortable: false },
  { key: 'scope', label: '範囲', wrap: true, sortable: false },
  { key: 'onPass', label: '合格時', wrap: true, sortable: false },
  { key: 'onFail', label: '不合格時', wrap: true, sortable: false },
  { key: 'source', label: '出典', sortable: false },
];

/** 講座の企業 1 社の行。entityId を渡すと講座名が 1 社ページへのリンクになる */
export function courseRow(r: CourseRow, examLabels: Record<string, string>, entityId?: string): DataTableRow {
  const small = (t: string | null) => <span className="text-xs">{t ?? '記載なし'}</span>;
  const exams = r.exams.map((e) => examLabels[e] ?? e).join('・');
  return {
    id: r.handle,
    values: { label: r.label, exams, price: Math.min(...r.offers.map((o) => o.priceYen)), offers: null, scope: r.scope, onPass: r.onPass, onFail: r.onFail, source: null },
    cells: {
      ...(entityId ? { label: <Link href={`/strategy/competitors?entity=${encodeURIComponent(entityId)}`}>{r.label}</Link> } : {}),
      exams: <span className="text-xs">{exams}</span>,
      price: yen(Math.min(...r.offers.map((o) => o.priceYen))),
      offers: (
        <span className="flex flex-col text-xs">
          {r.offers.map((o) => <span key={o.name} className="whitespace-nowrap">{o.name} {yen(o.priceYen)}{o.orMore ? '〜' : ''}</span>)}
        </span>
      ),
      scope: small(r.scope),
      onPass: small(r.onPass),
      onFail: small(r.onFail),
      source: (
        <a href={r.sourceUrl} target="_blank" rel="noreferrer" className="text-xs">
          {r.sourceKind === 'official' ? '公式' : '比較記事'}
        </a>
      ),
    },
  };
}
