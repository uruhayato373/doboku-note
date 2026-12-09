import Link from 'next/link';
import { DataTable, toDataTable, type DataTableCol } from '@/components/admin';
import { COURSE_COLUMNS, courseRow } from '@/components/competitor-courses';
import type { EntityAccount, EntityPosition, EntityView } from '@/lib/competitors';
import { documentLink } from '../../../../scripts/lib/page-documents.mjs';

const ACCOUNT_COLUMNS: DataTableCol<EntityAccount>[] = [
  { key: 'channelLabel', label: 'チャネル' },
  {
    key: 'label', label: 'アカウント', wrap: true,
    render: (a) => (a.url ? <a href={a.url} target="_blank" rel="noreferrer">{a.label}</a> : a.label),
  },
  { key: 'date', label: '取得日', render: (a) => a.date ?? '未取得' },
  {
    key: 'facts', label: '実測', wrap: true, sortable: false,
    render: (a) => (a.state === 'failed' ? '取得失敗' : a.state === 'missing' ? '未取得' : a.facts || '—'),
  },
  {
    key: 'changes', label: '前回からの変化', wrap: true, sortable: false,
    render: (a) => (a.changes.length ? a.changes.join(' ／ ') : '—'),
  },
];

const POSITION_COLUMNS: DataTableCol<EntityPosition>[] = [
  {
    key: 'label', label: '資格', wrap: true,
    render: (p) => <Link href={`/strategy/competitors?channel=positions&position=${encodeURIComponent(p.id)}`}>{p.label}</Link>,
  },
  { key: 'channelLabel', label: 'チャネル' },
  { key: 'holds', label: '押さえている所', wrap: true, sortable: false },
];

/** 競合 1 社の画面。同じ相手のアカウント・講座の観測・資格ごとの立ち位置・関連文書を 1 か所に並べる。見つからない id は 1 行で伝える */
export default function CompetitorEntityPanel({ view, examLabels }: { view: EntityView | null; examLabels: Record<string, string> }) {
  if (!view) return <p className="text-sm text-muted-foreground">この相手は追跡リストに無い</p>;
  const courses = view.accounts.flatMap((a) => (a.course ? [a.course] : []));
  return (
    <div className="flex flex-col gap-4">
      {view.exams.length > 0 && <p className="text-sm">対象資格: {view.exams.join('・')}</p>}
      <section>
        <h2 className="mb-2 text-sm font-semibold">アカウント</h2>
        <DataTable {...toDataTable(ACCOUNT_COLUMNS, view.accounts)} pageSize={30} />
      </section>
      {courses.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">講座の観測</h2>
          <DataTable columns={COURSE_COLUMNS} rows={courses.map((c) => courseRow(c, examLabels))} pageSize={30} />
        </section>
      )}
      <section>
        <h2 className="mb-2 text-sm font-semibold">立ち位置</h2>
        {view.positions.length ? (
          <DataTable {...toDataTable(POSITION_COLUMNS, view.positions)} pageSize={30} />
        ) : (
          <p className="text-sm text-muted-foreground">どの資格の立ち位置にも入っていない</p>
        )}
      </section>
      {view.docs.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold">文書</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {view.docs.map((d) => (
              <li key={d}><Link href={(documentLink(d) as { href: string }).href}>{d}</Link></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
