import { DetailList, DetailSheet, StatusBadge, type Tone } from '@/components/admin';
import { ListPage, type ListColumns, type ListRow } from '@/components/list-page';
import { loadAutomationIssues, loadAutomations, loadWorkflowRuns, type Automation, type WorkflowRunStatus } from '@/lib/automations';
import { jstDateTime } from '@/lib/format';
import { ATTENTION } from '@/lib/list-view';
import { issueRows, whenOf } from '../automation-parts';

export const dynamic = 'force-dynamic';

/**
 * /ops/ci — CI（GitHub Actions）の状態（read-only・DN-0851）。台帳（config/automations.json）の自動化と開いている Issue を
 * 1 つの一覧にし、失敗・要確認を要対応に出す。まとまり（groups）は列と絞り込み。
 * 状態は gh run list の直近の実行と、監視中（config.workflow-health）なら check-workflow-health と同じ判定から決める。
 * 役目・起動条件・読み手は行の詳細に入れる。
 */
export default async function CiAutomationsPage({ searchParams }: { searchParams: Promise<{ view?: string; group?: string }> }) {
  const { view, group } = await searchParams;
  const v = loadAutomations();
  const ci = v.automations.filter((a) => a.runner === 'github-actions');
  const [runs, issues] = await Promise.all([loadWorkflowRuns(v.automations), loadAutomationIssues(v.automations)]);
  // まとまりが台帳に無い行も黙って消さない
  const titles = new Map(v.groups.map((g) => [g.id, g.title]));
  const groupOf = (a: Automation) => titles.get(a.group ?? '') ?? 'まとまりなし';
  const judged = ci.map((a, i) => ({ a, i, r: runs.get(a.source.split('/').pop() as string) }))
    .map((x) => ({ ...x, s: stateOf(x.r) }))
    .sort((x, y) => x.s.rank - y.s.rank || x.i - y.i);
  const groups = [...new Set(ci.map(groupOf))];
  const current = group && groups.includes(group) ? group : null;
  const href = (x: string, g = current) => `/ops/ci?${new URLSearchParams({ view: x, ...(g ? { group: g } : {}) })}`;
  const rows: ListRow[] = [
    ...(current ? [] : issueRows(issues.issues.filter((i) => i.runner !== 'mac-launchd'), { name: 'name', group: 'group', state: 'state', last: 'last' })),
    ...judged.filter((x) => !current || groupOf(x.a) === current).map((x) => row(x.a, groupOf(x.a), x.s, x.r)),
  ];
  const missing = judged.filter((x) => x.s.label === '未取得');
  const problems = [
    v.error && `台帳を読めなかった: ${v.error}`,
    issues.error && `Issue を取れなかった: ${issues.error}`,
    missing.length > 0 && `${missing.length}/${judged.length} 本の実行結果を取れなかった`,
  ].filter((x): x is string => Boolean(x));
  return (
    <ListPage
      title="CI（GitHub Actions）"
      href={(x) => href(x)}
      view={view}
      selects={[{
        label: 'まとまり',
        options: [
          { label: 'すべて', href: href(view ?? ATTENTION, null), active: !current },
          ...groups.map((g) => ({ label: g, href: href(view ?? ATTENTION, g), active: g === current })),
        ],
      }]}
      model={{
        columns: COLUMNS,
        rows,
        views: [],
        attention: { checked: `${judged.length} 本の直近の実行と Issue を確認`, problems },
        search: '名前で絞り込む',
      }}
    />
  );
}

type State = { label: string; tone: Tone; rank: number; detail?: string };

/** 直近の実行と監視の判定から、人が見る 1 つの状態にする。rank が小さいほど上に並べる */
function stateOf(r: WorkflowRunStatus | undefined): State {
  if (!r || r.error) return { label: '未取得', tone: 'warn', rank: 1, detail: r?.error ?? undefined };
  const l = r.latest;
  if (!l) return { label: '実行なし', tone: 'neutral', rank: 3 };
  const key = l.status === 'completed' ? l.conclusion ?? 'unknown' : l.status;
  const unhealthy = r.health && !r.health.ok ? r.health.detail : undefined;
  if (key === 'failure' || key === 'timed_out') {
    return { label: r.consecutiveFailures && r.consecutiveFailures > 1 ? `失敗（${r.consecutiveFailures} 回続く）` : '失敗', tone: 'bad', rank: 0, detail: unhealthy };
  }
  if (unhealthy) return { label: '要確認', tone: 'warn', rank: 1, detail: unhealthy };
  if (key === 'in_progress' || key === 'queued') return { label: '実行中', tone: 'neutral', rank: 2 };
  if (key === 'success') return { label: '成功', tone: 'good', rank: 3 };
  return { label: key === 'cancelled' ? '取り消し' : key === 'skipped' ? '飛ばした' : key, tone: 'neutral', rank: 3 };
}

const COLUMNS: ListColumns = [
  { key: 'name', label: '名前', wrap: true },
  { key: 'group', label: 'まとまり' },
  { key: 'state', label: '状態' },
  { key: 'last', label: '最終実行' },
];

function row(a: Automation, group: string, s: State, r: WorkflowRunStatus | undefined): ListRow {
  return {
    id: a.id,
    views: s.rank <= 1 && s.label !== '未取得' ? [ATTENTION] : [],
    values: { name: a.title, group, state: s.label, last: r?.latest?.createdAt ?? null },
    cells: {
      name: (
        <DetailSheet trigger={a.title} title={a.title}>
          <DetailList
            items={[
              { label: '役目', value: a.purpose },
              { label: 'いつ', value: whenOf(a) },
              { label: '判定', value: s.detail },
              { label: '読み手', value: a.readers.join('・') },
            ]}
          />
        </DetailSheet>
      ),
      state: <StatusBadge tone={s.tone}>{s.label}</StatusBadge>,
      last: r?.latest ? jstDateTime(r.latest.createdAt, { short: true }) : '—',
    },
  };
}
