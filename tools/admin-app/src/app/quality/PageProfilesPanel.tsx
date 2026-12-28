import { DataTable, DetailSheet, DetailText, StatusBadge, type DataTableColumn, type UpTo5, type DataTableRow } from '@/components/admin';
import { findRepoRoot } from '@/lib/repo-root';
import { readDataset } from '../../../../../scripts/lib/dataset-io.mjs';

/** 品質 ＞ ページの種類: 採点プロファイル（台帳 config.page-quality-profiles）。表は種類と評価役の有無、担当や観点はシート。 */
type Evaluator = { agent: string; role: string; categories?: string[] };
type Profile = { id: string; label: string; focus: string; machineChecks: string[]; metrics: string[]; evaluators: Evaluator[]; evaluatorGap?: string; notApplicable: string[] };

const ROLE: Record<string, string> = { rubric: '採点', facts: '事実', figures: '図', tables: '表', render: '画面' };
const COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'label', label: 'ページの種類' },
  { key: 'gap', label: '採点の担当' },
];

export default function PageProfilesPanel() {
  const cfg = readDataset(findRepoRoot(), 'config.page-quality-profiles') as { profiles: Profile[]; metricsVocabulary: Record<string, string> };
  const rows: DataTableRow[] = cfg.profiles.map((p) => {
    return {
      id: p.id,
      values: { label: p.label, gap: p.evaluatorGap ? 'なし' : 'あり' },
      cells: {
        label: (
          <DetailSheet trigger={p.label} title={p.label} description={p.id}>
            <DetailText title="見る観点" items={[p.focus]} />
            <DetailText title="評価役" items={p.evaluators.map((e) => `${ROLE[e.role] ?? e.role}: ${e.agent}${e.categories ? `（${e.categories.join('・')}）` : ''}`)} />
            <DetailText title="評価役を置けない理由" items={[p.evaluatorGap]} />
            <DetailText title="機械の検査" items={[p.machineChecks.join('・')]} />
            <DetailText title="数える指標" items={[p.metrics.map((m) => cfg.metricsVocabulary[m] ?? m).join('・')]} />
            <DetailText title="当てはめない規則" items={p.notApplicable} />
          </DetailSheet>
        ),
        gap: <StatusBadge tone={p.evaluatorGap ? 'warn' : 'good'}>{p.evaluatorGap ? 'なし' : 'あり'}</StatusBadge>,
      },
    };
  });
  return <DataTable columns={COLUMNS} rows={rows} />;
}
