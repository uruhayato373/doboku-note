import { DataTable, FilterBar, FilterChip, StatRow, toDataTable, type DataTableCol, type UpTo5 } from '@/components/admin';
import { Stack } from '@/components/layout';
import SearchMonitorPanel from '@/components/SearchMonitorPanel';
import SearchTabs from '@/components/SearchTabs';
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

interface GscRow {
  keys: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

function gscCols(dimLabel: string, name: (key: string) => string): UpTo5<DataTableCol<GscRow>> {
  return [
    { key: 'key', label: dimLabel, wrap: true, render: (r) => name(r.keys?.[0] ?? '') },
    { key: 'clicks', label: 'クリック', num: true, render: (r) => fmt.int(r.clicks) },
    { key: 'impressions', label: '表示', num: true, render: (r) => fmt.int(r.impressions) },
    { key: 'ctr', label: 'CTR', num: true, render: (r) => fmt.pct(r.ctr) },
    { key: 'position', label: '掲載順位', num: true, render: (r) => fmt.dec(r.position, 1) },
  ];
}

function sortByClicks(rows: GscRow[]): GscRow[] {
  return rows.slice().sort((a, b) => (b.clicks || 0) - (a.clicks || 0));
}

export default async function GscPage({
  searchParams,
}: {
  searchParams: Promise<{ snapshot?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  const tab = sp.tab === 'page' ? 'page' : 'query';
  const queryHistory = listSnapshots('gsc.query');
  const querySnap: SnapshotFile | null = sp.snapshot
    ? snapshotByFile('gsc.query', sp.snapshot)
    : latestSnapshot('gsc.query');
  const pageSnap = latestSnapshot('gsc.page');

  const queryRows = sortByClicks(loadSnapshot<GscRow>(querySnap)?.rows ?? []);
  const pageRows = sortByClicks(loadSnapshot<GscRow>(pageSnap)?.rows ?? []);
  const qMeta = loadSnapshot(querySnap)?.meta;

  const totClicks = queryRows.reduce((s, r) => s + (r.clicks || 0), 0);
  const totImpr = queryRows.reduce((s, r) => s + (r.impressions || 0), 0);
  // スナップショットが無いときは合計を 0 と見せない
  const measured = queryRows.length > 0;

  const snap = tab === 'query' ? querySnap : pageSnap;

  return (
    <>
      <PageHead title="検索" sub={qMeta?.startDate ? `期間 ${qMeta.startDate} 〜 ${qMeta.endDate}` : undefined} />
      <SearchTabs current="/metrics/gsc" />

      <Stack>
        <SearchMonitorPanel />
        <StatRow
          items={[
            { label: 'クリック（上位100語）', value: measured ? fmt.int(totClicks) : '—', sub: measured ? undefined : 'データなし' },
            { label: '表示（上位100語）', value: measured ? fmt.int(totImpr) : '—', sub: measured ? undefined : 'データなし' },
            { label: '平均CTR', value: totImpr ? fmt.pct(totClicks / totImpr) : '—' },
          ]}
        />

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <FilterBar className="mb-0!">
            <FilterChip active={tab === 'query'} href="/metrics/gsc">検索語</FilterChip>
            <FilterChip active={tab === 'page'} href="/metrics/gsc?tab=page">ページ</FilterChip>
          </FilterBar>
          {tab === 'query' ? <SnapshotPicker basePath="/metrics/gsc" files={queryHistory} current={querySnap?.file ?? ''} /> : null}
          <Freshness snapshot={snap} />
        </div>

        {tab === 'query' ? (
          <DataTable key="query" {...toDataTable(gscCols('検索語', (k) => k), queryRows)} filter="検索語で絞り込み" />
        ) : (
          <DataTable key="page" {...toDataTable(gscCols('ページ', pageTitleOf()), pageRows)} filter="ページ名で絞り込み" />
        )}
      </Stack>
    </>
  );
}
