import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, DetailText, FilterSelect, type DataTableCol, type UpTo5, toDataTable } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { Notice } from '@/components/list-page';
import { STANCE_STATE, type PositionRow, type PositionView } from '@/lib/competitor-positions';

const RIVAL_COLUMNS: UpTo5<DataTableCol<PositionRow['rivals'][number]>> = [
  { key: 'channel', label: 'チャネル' },
  { key: 'label', label: '相手', wrap: true, render: (r) => <Link href={`/strategy/competitors?entity=${encodeURIComponent(r.entity)}`}>{r.label}</Link> },
  { key: 'holds', label: '押さえている所', wrap: true, sortable: false },
  { key: 'facts', label: '実測', wrap: true, sortable: false },
  { key: 'date', label: '取得日' },
];

const STANCE_COLUMNS: UpTo5<DataTableCol<PositionRow['stances'][number]>> = [
  { key: 'stage', label: '段階' },
  {
    key: 'text', label: '取る立ち位置', wrap: true, sortable: false,
    render: (a) => (
      <DetailSheet trigger={a.text} title={a.text}>
        <DetailList items={[{ label: '理由', value: a.why }, { label: '検索の確認', value: a.probe }]} />
      </DetailSheet>
    ),
  },
  { key: 'state', label: '状態', render: (a) => STANCE_STATE[a.state]?.label ?? a.state },
  { key: 'slots', label: '使う枠', num: true },
];

const AVOID_COLUMNS: UpTo5<DataTableCol<PositionRow['avoid'][number]>> = [
  { key: 'text', label: '勝負しない所', wrap: true, sortable: false },
  { key: 'why', label: '理由', wrap: true, sortable: false },
];

/** 資格を 1 つ選び、競合・取る所・勝負しない所を 1 画面で読む。数字は取得物から読む */
export default function CompetitorPositionsPanel({ view, current }: { view: PositionView; current?: string }) {
  const position = view.rows.find((r) => r.id === current) ?? view.rows[0];
  if (!position) return <p className="text-sm text-muted-foreground">データなし</p>;
  return (
    <Stack gap="lg">
      <div>
        <FilterSelect
          label="資格"
          options={view.rows.map((r) => ({ label: r.label, href: `/strategy/competitors?channel=positions&position=${r.id}`, active: r.id === position.id }))}
        />
      </div>
      <p className="m-0 text-sm">{position.summary}</p>
      {view.problems.map((p) => <Notice key={p} tone="bad" label="要対応">{p}</Notice>)}
      <Section title="取る立ち位置">
        <DataTable key={position.id} {...toDataTable(STANCE_COLUMNS, position.stances)} />
      </Section>
      <Section title={`競合（分析 ${position.reviewedOn}）`}>
        <DataTable key={position.id} {...toDataTable(RIVAL_COLUMNS, position.rivals)} />
      </Section>
      {position.avoid.length > 0 && (
        <Section title="勝負しない所">
          <DataTable key={position.id} {...toDataTable(AVOID_COLUMNS, position.avoid)} />
        </Section>
      )}
      {position.limits.length > 0 && (
        <p className="m-0 text-sm">
          <DetailSheet trigger={<span className="underline">調査の限界</span>} title="調査の限界">
            <DetailText title="限界" items={position.limits} />
          </DetailSheet>
        </p>
      )}
    </Stack>
  );
}
