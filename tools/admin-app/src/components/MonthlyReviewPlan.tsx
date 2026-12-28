import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, DetailText, StatusBadge, type DataTableColumn, type Tone, type UpTo5 } from '@/components/admin';
import { Section } from '@/components/layout';
import { findRepoRoot } from '@/lib/repo-root';
import { buildReport, reviewPeriod } from '../../../../scripts/lib/business-direction.mjs';
import { buildGate } from '../../../../scripts/lib/backlog-gate.mjs';
import { datasetPath } from '../../../../scripts/lib/datasets.mjs';
import { monthlyReadiness } from '../../../../scripts/lib/monthly-review-readiness.mjs';
import { todayJst } from '../../../../scripts/lib/jst-date.mjs';

type StepState = 'done' | 'waiting' | 'todo' | 'human';
type Step = { key: string; group: string; label: string; state: StepState; detail: string; command?: string };

const STATE: Record<StepState, { label: string; tone: Tone }> = {
  done: { label: '済', tone: 'good' },
  waiting: { label: '待ち', tone: 'neutral' },
  todo: { label: 'やる', tone: 'warn' },
  human: { label: '人が判断', tone: 'bad' },
};

const readJson = (root: string, rel: string) => {
  const p = join(root, rel);
  if (!existsSync(p)) return null;
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; }
};

/** 月次レビューの準備（データの確定・判断・記録）を、前の暦月について組み立てる。読めなければ null。 */
function loadPlan() {
  const root = findRepoRoot();
  const period = reviewPeriod('monthly') as { startDate: string; endDate: string };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let report: any;
  try { report = buildReport(root, period); } catch { return null; }
  const today = todayJst();
  const month = period.startDate.slice(0, 7);
  const gate = (() => {
    try { return (buildGate(readFileSync(join(root, '.claude/todo/backlog.md'), 'utf8'), today) as { monthly: { lowWithoutWhen: unknown[]; stale: unknown[] } }).monthly; } catch { return null; }
  })();
  return monthlyReadiness({
    period,
    today,
    salesMonths: readJson(root, datasetPath('note.sales'))?.months ?? {},
    trafficFetchedAt: readJson(root, datasetPath('note.referrers', { month }))?.fetchedAt ?? null,
    cells: report.cells,
    kdpMonth: readJson(root, datasetPath('kdp.royalties'))?.months?.[month] ?? null,
    gate,
    experiments: report.experiments,
    due: (report.due as { cadence: string; record: string | null }[]).find((x) => x.cadence === 'monthly') ?? null,
  }) as { month: string; steps: Step[]; summary: Record<string, number> };
}

const COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'state', label: '状態' },
  { key: 'label', label: 'やること', wrap: true },
  { key: 'group', label: '区分' },
];

/**
 * 今月やること（前の月の振り返りに向けた準備）。計画 ＞ 月間（/todo?f=monthly）に出す。表は終わっていないものだけ。
 * 状態の判定は scripts/lib/monthly-review-readiness.mjs。レビューの手順と実施の証拠は 戦略 ＞ レビュー ＞ 月次。
 */
export function MonthlyReviewPlan() {
  const plan = loadPlan();
  if (!plan) return null;
  const { steps, month, summary } = plan;
  // 画面に絵文字を出さない（バックログの低優先の印は言葉にする）
  const text = (t: string) => t.replaceAll('🟢', '低優先のカード');
  const open = steps.filter((s) => s.state !== 'done');
  const done = steps.filter((s) => s.state === 'done');
  return (
    <Section title={`今月やること（${month} の月次レビューに向けて・済 ${summary.done} / ${summary.total}）`}>
      <DataTable
        columns={COLUMNS}
        emptyText="残りはありません"
        rows={open.map((s) => ({
          id: s.key,
          values: { state: STATE[s.state].label, label: text(s.label), group: s.group },
          cells: {
            state: <StatusBadge tone={STATE[s.state].tone}>{STATE[s.state].label}</StatusBadge>,
            label: (
              <DetailSheet trigger={text(s.label)} title={text(s.label)}>
                <DetailText title="内容" items={[text(s.detail)]} />
                <DetailList items={[{ label: '実行するコマンド', value: s.command ? <code className="text-xs">{s.command}</code> : null }]} />
              </DetailSheet>
            ),
          },
        }))}
      />
      <p className="m-0 flex flex-wrap gap-4 text-sm">
        {done.length > 0 && (
          <DetailSheet trigger={<span className="underline">済んだもの {done.length} 件</span>} title="済んだもの">
            <DetailText title="済" items={done.map((s) => text(s.label))} />
          </DetailSheet>
        )}
        <Link href="/metrics/business/monthly">レビューの手順と実施状況</Link>
      </p>
    </Section>
  );
}
