import type { ReactNode } from 'react';
import { DataTable, FilterBar, FilterChip, toDataTable, type DataTableCol, type UpTo5 } from '@/components/admin';
import { Stack } from '@/components/layout';
import { Freshness, PageHead, SnapshotPicker, fmt } from '@/components/ui';
import {
  latestSnapshot,
  listSnapshots,
  loadSnapshot,
  snapshotByFile,
  type SnapshotFile,
} from '@/lib/snapshots';
import { pageTitleOf } from '@/lib/page-titles';

export const dynamic = 'force-dynamic';

interface GaRow {
  activeUsers: number;
  sessions: number;
  engagementRate: number;
  averageSessionDuration: number;
  [k: string]: unknown;
}

/** 標準 GA4 指標 4 列（dim ラベル列は呼び出し側で先頭に差す）。 */
function cols4(first: DataTableCol<GaRow>): UpTo5<DataTableCol<GaRow>> {
  return [
    first,
    { key: 'activeUsers', label: 'ユーザー', num: true, render: (r) => fmt.int(r.activeUsers) },
    { key: 'sessions', label: 'セッション', num: true, render: (r) => fmt.int(r.sessions) },
    { key: 'engagementRate', label: 'エンゲージ率', num: true, render: (r) => fmt.pct(r.engagementRate) },
    { key: 'averageSessionDuration', label: '平均滞在', num: true, render: (r) => fmt.dur(r.averageSessionDuration) },
  ];
}

const byUsers = (rows: GaRow[]) => rows.slice().sort((a, b) => (b.activeUsers || 0) - (a.activeUsers || 0));

/** 取得日の新しさと、履歴があれば取得日の切り替え */
function Head({ snap, children }: { snap: SnapshotFile | null; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {children}
      <Freshness snapshot={snap} />
    </div>
  );
}

function DimTable({ snap, dimKey, dimLabel }: { snap: SnapshotFile | null; dimKey: string; dimLabel: string }) {
  const rows = byUsers(loadSnapshot<GaRow>(snap)?.rows ?? []);
  return (
    <>
      <Head snap={snap} />
      <DataTable {...toDataTable(cols4({ key: dimKey, label: dimLabel, wrap: true, render: (r) => String(r[dimKey] ?? '') }), rows)} />
    </>
  );
}

interface SourceAuditRow {
  source: string;
  totalUsers: number;
  sessions?: number;
  foreignRatio: number;
  engagementRate: number;
  ai?: boolean;
  [k: string]: unknown;
}

/** 参照元別（週次の bot 監査の報告。AI アシスタントの参照元は人数が少なくても残る）。 */
function SourceAudit({ snap }: { snap: SnapshotFile | null }) {
  const rows = (loadSnapshot<SourceAuditRow>(snap)?.rows ?? []).slice().sort((a, b) => (b.totalUsers || 0) - (a.totalUsers || 0));
  const top = rows.filter((r, i) => i < 20 || r.ai);
  const cols: UpTo5<DataTableCol<SourceAuditRow>> = [
    { key: 'source', label: '参照元', render: (r) => (r.ai ? `${r.source}（AI）` : r.source) },
    { key: 'totalUsers', label: 'ユーザー', num: true, render: (r) => fmt.int(r.totalUsers) },
    { key: 'sessions', label: 'セッション', num: true, render: (r) => (r.sessions == null ? '—' : fmt.int(r.sessions)) },
    { key: 'engagementRate', label: 'エンゲージ率', num: true, render: (r) => fmt.pct(r.engagementRate) },
    { key: 'foreignRatio', label: '海外比率', num: true, render: (r) => fmt.pct(r.foreignRatio) },
  ];
  return (
    <>
      <Head snap={snap} />
      <DataTable {...toDataTable(cols, top)} />
    </>
  );
}

export default async function Ga4Page({
  searchParams,
}: {
  searchParams: Promise<{ snapshot?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  const TABS = [
    { id: 'channel', label: 'チャネル' },
    { id: 'page', label: 'ページ' },
    { id: 'source', label: '参照元' },
    { id: 'sns', label: 'SNS 流入' },
  ];
  const tab = TABS.some((x) => x.id === sp.tab) ? (sp.tab as string) : 'channel';

  // page テーブルのみ ?snapshot= で履歴切替可能にする。
  const pageHistory = listSnapshots('ga4.page');
  const pageSnap = sp.snapshot ? snapshotByFile('ga4.page', sp.snapshot) : latestSnapshot('ga4.page');

  const title = pageTitleOf();

  return (
    <>
      <PageHead title="アクセス（GA4）" />

      <Stack>
        <FilterBar className="mb-0!">
          {TABS.map((x) => (
            <FilterChip key={x.id} active={x.id === tab} href={x.id === 'channel' ? '/metrics/ga4' : `/metrics/ga4?tab=${x.id}`}>
              {x.label}
            </FilterChip>
          ))}
        </FilterBar>
        {tab === 'channel' && <DimTable snap={latestSnapshot('ga4.channel')} dimKey="channel" dimLabel="チャネル" />}

        {tab === 'page' && (
          <>
            <Head snap={pageSnap}>
              <SnapshotPicker basePath="/metrics/ga4" keep={{ tab: 'page' }} files={pageHistory} current={pageSnap?.file ?? ''} />
            </Head>
            <DataTable
              {...toDataTable(
                cols4({ key: 'page', label: 'ページ（上位20）', wrap: true, render: (r) => title(String(r.page ?? '')) }),
                byUsers(loadSnapshot<GaRow>(pageSnap)?.rows ?? []).slice(0, 20),
              )}
            />
          </>
        )}

        {tab === 'source' && <SourceAudit snap={latestSnapshot('ga4.bot-audit')} />}
        {tab === 'sns' && <DimTable snap={latestSnapshot('ga4.source-medium-sns')} dimKey="sourceMedium" dimLabel="流入元" />}
      </Stack>
    </>
  );
}
