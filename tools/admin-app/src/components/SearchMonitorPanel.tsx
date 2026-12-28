import Link from 'next/link';
import { DataTable, DetailSheet, StatRow, StatusBadge, toDataTable, type DataTableCol, type Tone, type UpTo5 } from '@/components/admin';
import { Section, Stack } from '@/components/layout';
import { findRepoRoot } from '@/lib/repo-root';
import { jstDateTime, num } from '@/lib/format';
import { judgeFromRoot, loadSearchMonitor, scopeLabeler } from '../../../../scripts/lib/search-monitor-io.mjs';
import { NOTICE_LABELS } from '../../../../scripts/lib/search-monitor.mjs';

/** 検索の日次監視。判定は scripts/lib/search-monitor.mjs（週次・月次・通知と同じ）で、ここは表示だけ */
type Side = { startDate: string; endDate: string; clicks: number; impressions: number; position: number | null };
type Comparison = { comparable: boolean; cur?: Side; prev?: Side; positionDelta?: number | null; clicksPct?: number | null; impressionsPct?: number | null };
type Decision = { owner: string; action: string; nextCheckDate: string; backlog: string | null };
type Incident = { id: string; openedEnd: string; latest: Comparison; decision: Decision | null };
type Notice = { kind: keyof typeof NOTICE_LABELS; scope: string; comparison: Comparison };
type Judged = {
  end: string | null;
  state: 'ok' | 'notice' | 'attention' | 'unknown';
  data: { gsc: { last: string | null }; ga4: { last: string | null }; issues: { source: string; detail: string }[] };
  evaluation: { all: Comparison; regular: Comparison; devices: Record<string, Comparison>; segments: Record<string, Comparison>; pastExam: Comparison; notices: Notice[] } | null;
  open: Incident[];
  stopped: { name: string; label: string; end: string }[];
};
type Row = { label: string; c: Comparison };

const STATE: Record<Judged['state'], { label: string; tone: Tone }> = {
  ok: { label: '正常', tone: 'good' },
  notice: { label: '注意', tone: 'warn' },
  attention: { label: '要調査', tone: 'bad' },
  unknown: { label: '判定できない', tone: 'neutral' },
};
const signed = (v: number | null | undefined, digits: number, unit = '') => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}${unit}`);
/** 値と前の 7 日との差を 1 つのセルに並べる */
const withDiff = (value: string, diff: string) => (
  <span>
    {value} <span className="text-xs text-muted-foreground">{diff}</span>
  </span>
);
const COLS: UpTo5<DataTableCol<Row & { position: number | null; clicks: number | null; impressions: number | null }>> = [
  { key: 'label', label: '母集団' },
  { key: 'position', label: '順位（差）', num: true, render: (r) => withDiff(r.c.cur?.position?.toFixed(1) ?? '—', signed(r.c.positionDelta, 1)) },
  { key: 'clicks', label: 'クリック（増減）', num: true, render: (r) => withDiff(r.c.cur ? num(r.c.cur.clicks) : '—', signed(r.c.clicksPct, 0, '%')) },
  { key: 'impressions', label: '表示（増減）', num: true, render: (r) => withDiff(r.c.cur ? num(r.c.cur.impressions) : '—', signed(r.c.impressionsPct, 0, '%')) },
];

/** データの欠け・計測の停止・案件・注意。何も無ければ何も出さない */
function Alerts({ judged }: { judged: Judged }) {
  return (
    <>
      {judged.data.issues.map((i) => (
        <p key={i.source + i.detail} className="m-0 text-sm"><StatusBadge tone="bad">データの欠け</StatusBadge> {i.source} {i.detail}</p>
      ))}
      {judged.stopped.map((s) => (
        <p key={s.name} className="m-0 text-sm"><StatusBadge tone="bad">計測の停止</StatusBadge> {s.label}が {s.end} まで 0</p>
      ))}
      {judged.open.map((i) => (
        <p key={i.id} className="m-0 text-sm">
          <StatusBadge tone="bad">要調査</StatusBadge> {i.openedEnd} から継続。発生前の週と比べ 順位 {signed(i.latest.positionDelta, 1)}・クリック {signed(i.latest.clicksPct, 0, '%')}。
          {i.decision ? `${i.decision.owner}: ${i.decision.action}（再判定 ${i.decision.nextCheckDate}${i.decision.backlog ? `・${i.decision.backlog}` : ''}）` : '担当が未記入'}
          {' '}<Link href="/metrics/business/weekly">週次レビュー</Link>
        </p>
      ))}
      {!judged.open.length && judged.evaluation?.notices.filter((n) => !['device', 'segment'].includes(n.kind)).map((n) => (
        <p key={n.kind + n.scope} className="m-0 text-sm"><StatusBadge tone="warn">注意</StatusBadge> {NOTICE_LABELS[n.kind]}</p>
      ))}
    </>
  );
}

/** レビューの画面に出す要約。判定の札・1 行の結論・内訳（検索の画面）へのリンクだけ */
export function SearchMonitorSummary() {
  const judged = judgeFromRoot(findRepoRoot()) as Judged;
  const c = judged.evaluation?.regular;
  const count =
    judged.data.issues.length + judged.stopped.length + judged.open.length +
    (judged.open.length ? 0 : (judged.evaluation?.notices.filter((n) => !['device', 'segment'].includes(n.kind)).length ?? 0));
  return (
    <p className="m-0 flex flex-wrap items-center gap-2 text-sm">
      <StatusBadge tone={STATE[judged.state].tone}>{STATE[judged.state].label}</StatusBadge>
      {c?.cur ? `順位 ${signed(c.positionDelta, 1)}・クリック ${signed(c.clicksPct, 0, '%')}・表示 ${signed(c.impressionsPct, 0, '%')}（${c.cur.startDate.slice(5)}〜${c.cur.endDate.slice(5)}・速報以外）` : '比べられない'}
      {count > 0 && (
        <DetailSheet trigger={<span className="underline">気になる点 {count} 件</span>} title="検索で気になる点">
          <Alerts judged={judged} />
        </DetailSheet>
      )}
      <Link href="/metrics/gsc">内訳</Link>
    </p>
  );
}

export default function SearchMonitorPanel() {
  const root = findRepoRoot();
  const judged = judgeFromRoot(root) as Judged;
  const { gsc } = loadSearchMonitor(root) as { gsc: { fetchedAt: string } | null };
  const labelOf = scopeLabeler(root);
  const e = judged.evaluation;
  const state = STATE[judged.state];
  const cur = e?.all.cur;
  const rows: Row[] = e
    ? [
        { label: 'サイト全体', c: e.all },
        { label: '速報以外', c: e.regular },
        { label: 'PC', c: e.devices.desktop },
        { label: 'スマホ', c: e.devices.mobile },
        { label: '過去問', c: e.pastExam },
        ...Object.entries(e.segments).filter(([, c]) => (c.cur?.impressions ?? 0) >= 300).map(([s, c]) => ({ label: labelOf(`segment:${s}`), c })),
      ]
    : [];
  return (
    <Section title="7 日間の変化" note={gsc ? `更新 ${jstDateTime(gsc.fetchedAt, { short: true })}` : undefined}>
      <Stack gap="sm">
        <StatRow
          items={[
            { label: '判定', value: <StatusBadge tone={state.tone}>{state.label}</StatusBadge> },
            { label: '期間', value: cur ? `${cur.startDate.slice(5)}〜${cur.endDate.slice(5)}` : '—', sub: '前の 7 日と比較・全地域' },
            { label: '確定日', value: judged.data.gsc.last ?? '—', sub: `GA4 ${judged.data.ga4.last ?? '—'}（直近は暫定）` },
          ]}
        />
        <Alerts judged={judged} />
        {rows.length > 0 ? (
          <DataTable
            {...toDataTable(COLS, rows.map((r) => ({ ...r, position: r.c.cur?.position ?? null, clicks: r.c.cur?.clicks ?? null, impressions: r.c.cur?.impressions ?? null })))}
          />
        ) : (
          <p className="m-0 text-sm">日別の履歴が無い</p>
        )}
      </Stack>
    </Section>
  );
}
