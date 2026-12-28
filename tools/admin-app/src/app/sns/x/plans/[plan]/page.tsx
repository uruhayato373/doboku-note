import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  DataTable, DetailList, DetailSheet, PanelCard, StatRow, StatusBadge, type DataTableColumn, type DataTableRow, type Tone, type UpTo5,
} from '@/components/admin';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import CopyButton from '@/components/CopyButton';
import { approvalState, loadXPlan } from '@/lib/x-plans';

export const dynamic = 'force-dynamic';

/** /sns/x/plans/<計画ファイル名> — 承認コマンドを打つ前に、その月の投稿の全文と承認の状態を見る（read-only） */
const STATE: Record<ReturnType<typeof approvalState>, { label: string; tone: Tone }> = {
  approved: { label: '承認済み', tone: 'good' },
  pending: { label: '未承認', tone: 'warn' },
  locked: { label: '予約後で触らない', tone: 'neutral' },
};

const COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'at', label: '日時・時間帯' },
  { key: 'frame', label: '年間の枠' },
  { key: 'status', label: '台帳の状態' },
  { key: 'approval', label: '承認' },
  { key: 'text', label: '本文', wrap: true, sortable: false },
];

export default async function XPlanDetailPage({ params }: { params: Promise<{ plan: string }> }) {
  const { plan: raw } = await params;
  const file = decodeURIComponent(raw);
  const p = loadXPlan(file);
  if (!p) notFound();

  const rows: DataTableRow[] = [...p.rows]
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
    .map((r): DataTableRow => {
      const s = STATE[approvalState(r)];
      return {
        id: r.id,
        values: { at: `${r.date} ${r.time}`, frame: r.frame, status: r.status, approval: s.label, text: r.text },
        cells: {
          at: <span className="whitespace-nowrap tabular-nums">{r.date} {r.time}<span className="block text-xs text-muted-foreground">{r.slot}</span></span>,
          approval: <StatusBadge tone={s.tone}>{s.label}</StatusBadge>,
          text: <span className="block whitespace-pre-wrap">{r.text}</span>,
        },
      };
    });

  const count = (k: ReturnType<typeof approvalState>) => p.rows.filter((r) => approvalState(r) === k).length;
  const cmd = `npm run registry -- approve-x-plan --plan ${p.plan} --expect ${p.digest}`;

  return (
    <>
      <PageHead title={p.plan.replace(/\.json$/, '')} />
      <Stack>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <Link href="/sns/x/plans">← X の月次計画</Link>
          {p.unresolved.length ? null : (
            <span className="flex flex-wrap items-center gap-3">
              <DetailSheet trigger="承認のしかた" title="承認のしかた" description="本文と日時を表で確かめてから、ターミナルで打つ。予約後の投稿は書き換えない。">
                <DetailList
                  items={[
                    { label: '承認する数', value: p.toWrite },
                    { label: 'コマンド', value: <code className="break-all text-xs">{cmd}</code> },
                  ]}
                />
              </DetailSheet>
              <CopyButton text={cmd} label="承認コマンドをコピー" />
            </span>
          )}
        </div>

        <StatRow
          items={[
            { label: '投稿', value: p.rows.length + p.unresolved.length },
            { label: '未承認', value: count('pending') },
            { label: '承認済み', value: count('approved') },
            { label: '予約後', value: count('locked') },
          ]}
        />

        {p.unresolved.length ? (
          <PanelCard title={`台帳に結べない投稿（${p.unresolved.length} 件）`} description="直してから開き直すと承認できる">
            <ul className="m-0 list-disc pl-5 text-sm">
              {p.unresolved.map((u) => <li key={u}>{u}</li>)}
            </ul>
          </PanelCard>
        ) : null}

        <DataTable columns={COLUMNS} rows={rows} filter="投稿を絞り込む" emptyText="投稿がない" />
      </Stack>
    </>
  );
}
