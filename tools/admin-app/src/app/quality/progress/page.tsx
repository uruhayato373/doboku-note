import { DataTable, DetailList, DetailSheet, FilterBar, FilterChip, ScreenTabs, type DataTableColumn, type UpTo5, type DataTableRow } from '@/components/admin';
import { Stack } from '@/components/layout';
import { PageHead } from '@/components/ui';
import { findRepoRoot } from '@/lib/repo-root';
import { loadQualityProgress } from '../../../../../../scripts/lib/quality-progress.mjs';

export const dynamic = 'force-dynamic';

/**
 * 管理 ＞ 品質概観 ＞ 品質サイクル進捗。総監キーワードページの採点（weighted・弱い軸）とリライト状況。
 * 組み立ては scripts/lib/quality-progress.mjs（旧 docs/editorial/05_品質サイクル進捗.md を置き換え）。
 */
type Row = { slug: string; title: string; gscPos: number | null; impr: number; clicks: number; weighted: number; weakAxes: string[]; rewriteCount: number; status: string; lastDate: string };

const STATUS_JA: Record<string, string> = { approved: '承認', verified: '採点済み', rewritten: 'リライト済み', 未着手: '未着手' };
/** 採点の軸（.claude/knowledge/reference/keyword-qa-rubric.md の 5 軸） */
const AXIS_JA: Record<string, string> = { structure: '構成', mobile: 'スマホ表示', principle: '内容', reference: '参考資料', linking: '関連付け' };

const PROGRESS_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'title', label: 'キーワード', wrap: true },
  { key: 'weighted', label: '総合点', num: true },
  { key: 'weakAxes', label: '弱い点', wrap: true },
  { key: 'status', label: '状態' },
  { key: 'impr', label: '検索表示', num: true },
];

export default async function QualityProgressPage({ searchParams }: { searchParams: Promise<{ status?: string; below?: string }> }) {
  const { status, below } = await searchParams;
  const v = loadQualityProgress(findRepoRoot()) as { present: boolean; rows: Row[]; summary: { total: number; lt2: number; lt25: number; byStatus: Record<string, number> } };
  const links = [{ label: '品質概観', href: '/quality' }];
  if (!v.present) {
    return (
      <>
        <PageHead title="品質サイクル進捗" />
        <Stack>
          <ScreenTabs tabs={[]} links={links} />
          <p className="m-0 text-sm">採点データがありません。</p>
        </Stack>
      </>
    );
  }
  const rows = v.rows.filter((r) => (!status || r.status === status) && (!below || r.weighted < Number(below)));
  const progressRows: DataTableRow[] = rows.map((r) => {
    const weak = r.weakAxes.map((a) => AXIS_JA[a] ?? a).join('・');
    const state = STATUS_JA[r.status] ?? r.status;
    return {
      id: r.slug,
      values: { title: r.title, weighted: r.weighted, weakAxes: weak || null, status: state, impr: r.impr },
      cells: {
        title: (
          <DetailSheet trigger={r.title} title={r.title} description={r.slug}>
            <DetailList
              items={[
                { label: '検索順位', value: r.gscPos == null ? '—' : r.gscPos.toFixed(1) },
                { label: 'クリック', value: r.clicks },
                { label: 'リライト回数', value: r.rewriteCount },
                { label: '最終更新', value: r.lastDate },
              ]}
            />
          </DetailSheet>
        ),
        weighted: r.weighted.toFixed(2),
      },
    };
  });
  const href = (q: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, x]) => x) as [string, string][]);
    return `/quality/progress${p.size ? `?${p}` : ''}`;
  };

  return (
    <>
      <PageHead title="品質サイクル進捗（総監キーワード）" />
      <Stack>
        <ScreenTabs tabs={[]} links={links} />
        <FilterBar className="mb-0!">
          <FilterChip active={!status && !below} href={href({})}>すべて {v.summary.total}</FilterChip>
          {Object.entries(v.summary.byStatus).map(([s, n]) => (
            <FilterChip key={s} active={status === s} href={href({ status: s, below })}>
              {STATUS_JA[s] ?? s} {n}
            </FilterChip>
          ))}
          <FilterChip active={below === '2.5'} href={href({ status, below: '2.5' })}>
            2.5 未満 {v.summary.lt25}
          </FilterChip>
        </FilterBar>
        <DataTable columns={PROGRESS_COLUMNS} rows={progressRows} filter="キーワードで絞り込む" />
      </Stack>
    </>
  );
}
