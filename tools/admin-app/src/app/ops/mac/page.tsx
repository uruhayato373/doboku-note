import { DetailList, DetailSheet, StatusBadge, type Tone } from '@/components/admin';
import { ListPage, type ListColumns, type ListRow } from '@/components/list-page';
import { loadAutomationIssues, loadAutomations, loadSaturday, type Automation, type CollectVerdict, type SaturdayView } from '@/lib/automations';
import { jstDateTime } from '@/lib/format';
import { ATTENTION } from '@/lib/list-view';
import { issueRows, whenOf } from '../automation-parts';

export const dynamic = 'force-dynamic';

/**
 * /ops/mac — Mac の自動実行（read-only・DN-0851）。人が見る画面なので、土曜の流れ（収集の前 → GSC の記録 → 週次レビュー →
 * 収集の後）の段ごとの結果と、収集の段のうち落ちたものの理由だけを出す。判定は既存の部品のまま
 * （収集＝weekly-collect-plan の judgeRuns、GSC の記録＝check-gsc-auto-review --json の gates、レビュー＝review-automation の weeklyLaunchd）。
 * ログの置き場・取り直しのコマンドは scripts/scheduled/weekly-review.sh と docs/operations/02_自動化マップ.md にある。
 */
export default async function MacAutomationsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams;
  const v = loadAutomations();
  const [sat, issues] = await Promise.all([loadSaturday(), loadAutomationIssues(v.automations)]);
  const chain = [collectStep(v.collect, 'pre', '収集（前）'), gscStep(sat), reviewStep(sat), collectStep(v.collect, 'post', '収集（後）')];
  const rows = [
    ...chain.map(chainRow),
    ...issueRows(issues.issues.filter((i) => i.runner === 'mac-launchd'), { name: 'name', group: 'group', state: 'state', last: 'last' }),
    ...stageRows(v.collect),
    ...v.automations.filter((a) => a.runner === 'mac-launchd').map(launchdRow),
  ];
  const problems = [
    v.error && `台帳を読めなかった: ${v.error}`,
    issues.error && `Issue を取れなかった: ${issues.error}`,
    !v.collect && '収集はまだ一度も回っていない',
    ...chain.filter((s) => s.status === 'unknown').map((s) => `${s.label}を確かめられない（${s.note}）`),
  ].filter((x): x is string => Boolean(x));
  return (
    <ListPage
      title="Mac の自動実行"
      href={(x) => `/ops/mac?view=${x}`}
      view={view}
      model={{
        columns: COLUMNS,
        rows,
        views: [
          { id: 'chain', label: '土曜の流れ' },
          { id: 'collect', label: '収集の段' },
          { id: 'launchd', label: '定期実行' },
        ],
        attention: { checked: '土曜の流れ・収集の段・Issue を確認', problems },
        search: '名前で絞り込む',
      }}
    />
  );
}

const COLUMNS: ListColumns = [
  { key: 'name', label: '名前', wrap: true },
  { key: 'group', label: '分類' },
  { key: 'state', label: '結果' },
  { key: 'last', label: '最後・予定' },
];

type StepStatus = 'ok' | 'warn' | 'failed' | 'skipped' | 'running' | 'unknown';
const STEP_TONE: Record<StepStatus, Tone> = { ok: 'good', warn: 'warn', failed: 'bad', skipped: 'neutral', running: 'warn', unknown: 'neutral' };
const STEP_LABEL: Record<StepStatus, string> = { ok: '成功', warn: '注意', failed: '失敗', skipped: '飛ばした', running: '途中で止まった', unknown: '不明' };
type Step = { id: string; label: string; status: StepStatus; when: string | null; note: string };

function chainRow(s: Step): ListRow {
  const bad = s.status === 'failed' || s.status === 'warn' || s.status === 'running';
  return {
    id: s.id,
    views: ['chain', ...(bad ? [ATTENTION] : [])],
    values: { name: s.label, group: '土曜の流れ', state: STEP_LABEL[s.status], last: s.when },
    cells: {
      name: s.note ? (
        <DetailSheet trigger={s.label} title={s.label}>
          <DetailList items={[{ label: '状況', value: s.note }]} />
        </DetailSheet>
      ) : s.label,
      state: <StatusBadge tone={STEP_TONE[s.status]}>{STEP_LABEL[s.status]}</StatusBadge>,
    },
  };
}

function collectStep(v: CollectVerdict | null, phase: 'pre' | 'post', label: string): Step {
  const id = `collect-${phase}`;
  if (!v) return { id, label, status: 'unknown', when: null, note: 'まだ一度も回っていない' };
  const stages = v.stages.filter((s) => s.phase === phase);
  const failed = stages.filter((s) => s.status === 'failed' || s.status === 'missing').length;
  const warn = stages.filter((s) => s.status === 'warn').length;
  const finishedAt = v.phases.find((p) => p.phase === phase)?.finishedAt;
  return {
    id, label,
    status: failed ? 'failed' : warn ? 'warn' : 'ok',
    when: finishedAt ? jstDateTime(finishedAt, { short: true }) : null,
    note: failed || warn ? [failed && `${failed} 段が失敗`, warn && `${warn} 段に注意`].filter(Boolean).join('・') : '',
  };
}

function gscStep(sat: SaturdayView): Step {
  const base = { id: 'gsc-record', label: 'GSC の記録' };
  if (sat.launchd?.last?.gscFailed) return { ...base, status: 'failed', when: jstDateTime(sat.launchd.last.at, { short: true }), note: '' };
  const g = sat.gsc.gates;
  if (!g) return { ...base, status: 'unknown', when: null, note: '判定を取れなかった' };
  const due = [!g.gscDataStale && !g.weeklyAlreadyLogged && '週次の記録が要る', !g.monthlyAlreadyLogged && 'coverage の記録が要る'].filter(Boolean).join('・');
  return { ...base, status: due ? 'warn' : 'ok', when: g.latestWeeklyEntry?.replaceAll('-', '/') ?? null, note: due };
}

function reviewStep(sat: SaturdayView): Step {
  const base = { id: 'weekly-review', label: '週次レビュー' };
  if (!sat.launchd) return { ...base, status: 'unknown', when: null, note: 'この端末では確かめられない' };
  if (!sat.launchd.installed) return { ...base, status: 'failed', when: null, note: '未登録' };
  const last = sat.launchd.last;
  if (!last) return { ...base, status: 'unknown', when: null, note: 'まだ一度も動いていない' };
  const d = sat.draft;
  const missing = d && !('broken' in d) && d.missing.length ? `材料の欠け ${d.missing.length} 件` : '';
  return { ...base, status: last.result, when: jstDateTime(last.at, { short: true }), note: missing };
}

const STAGE_TONE: Record<string, Tone> = { ok: 'good', warn: 'warn', skipped: 'neutral', failed: 'bad', missing: 'bad' };
const STAGE_LABEL: Record<string, string> = { ok: '成功', warn: '注意', skipped: '飛ばした', failed: '失敗', missing: '記録なし' };
const PHASE_LABEL: Record<string, string> = { pre: '前', post: '後' };

/** 収集の段ごとの最新の結果。落ちた段を上に並べ、理由は 1 行に切る */
function stageRows(v: CollectVerdict | null): ListRow[] {
  const rank = (s: string) => (s === 'failed' || s === 'missing' ? 0 : s === 'warn' ? 1 : 2);
  return (v?.stages ?? [])
    .map((s, i) => ({ s, i }))
    .sort((x, y) => rank(x.s.status) - rank(y.s.status) || x.i - y.i)
    .map(({ s }): ListRow => {
      // 検査の出力の頭（[check-…] ✗）と 2 文目以降は人には要らない
      const reason = s.status === 'ok' ? '' : (s.reason ?? '').split(/[\n。]/)[0].replace(/^\[[^\]]+\]\s*[✗✓]?\s*/, '');
      const name = s.title.replace(/（[^）]*）$/, '');
      const state = STAGE_LABEL[s.status] ?? s.status;
      return {
        id: s.id,
        views: ['collect', ...(rank(s.status) < 2 ? [ATTENTION] : [])],
        values: { name, group: `収集（${PHASE_LABEL[s.phase] ?? s.phase}）`, state, last: s.at ? jstDateTime(s.at, { short: true }) : null },
        cells: {
          name: reason ? (
            <DetailSheet trigger={name} title={name}>
              <DetailList items={[{ label: '理由', value: reason }]} />
            </DetailSheet>
          ) : name,
          state: <StatusBadge tone={STAGE_TONE[s.status] ?? 'neutral'}>{state}</StatusBadge>,
        },
      };
    });
}

function launchdRow(a: Automation): ListRow {
  return {
    id: a.id,
    views: ['launchd'],
    values: { name: a.title, group: '定期実行', state: null, last: whenOf(a) },
  };
}
