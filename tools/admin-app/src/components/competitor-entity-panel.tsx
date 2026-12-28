import Link from 'next/link';
import { DataTable, toDataTable, type DataTableCol, type UpTo5 } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { COURSE_COLUMNS, courseRow } from '@/components/competitor-courses';
import type { EntityAccount, EntityPosition, EntityView } from '@/lib/competitors';
import { documentLink } from '../../../../scripts/lib/page-documents.mjs';

const ACCOUNT_COLUMNS: UpTo5<DataTableCol<EntityAccount>> = [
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

const POSITION_COLUMNS: UpTo5<DataTableCol<EntityPosition>> = [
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
    <Stack gap="lg">
      {view.exams.length > 0 && <p className="m-0 text-sm">対象資格: {view.exams.join('・')}</p>}
      <Section title="アカウント">
        <DataTable {...toDataTable(ACCOUNT_COLUMNS, view.accounts)} />
      </Section>
      {courses.length > 0 && (
        <Section title="講座の観測">
          <DataTable columns={COURSE_COLUMNS} rows={courses.map((c) => courseRow(c, examLabels))} />
        </Section>
      )}
      <Section title="立ち位置">
        {view.positions.length ? (
          <DataTable {...toDataTable(POSITION_COLUMNS, view.positions)} />
        ) : (
          <p className="m-0 text-sm text-muted-foreground">どの資格の立ち位置にも入っていない</p>
        )}
      </Section>
      {view.docs.length > 0 && (
        <Section title="文書">
          <ul className="m-0 flex flex-col gap-1 text-sm">
            {view.docs.map((d) => {
              const link = documentLink(d) as { href: string; label: string };
              return (
                <li key={d}><Link href={link.href}>{link.label}</Link></li>
              );
            })}
          </ul>
        </Section>
      )}
    </Stack>
  );
}
