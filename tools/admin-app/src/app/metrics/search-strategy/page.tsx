import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, DetailText, FilterSelect, StatusBadge, type DataTableColumn, type DataTableRow, type Tone, type UpTo5, FilterBar, FilterChip } from '@/components/admin';
import { Stack } from '@/components/layout';
import SearchTabs from '@/components/SearchTabs';
import { PageHead } from '@/components/ui';
import { pageTitleOf } from '@/lib/page-titles';
import { findRepoRoot } from '@/lib/repo-root';
import { buildSearchOpportunities, candidateMarks } from '../../../../../../scripts/lib/search-opportunities.mjs';
import { PHASES, RESULTS } from '../../../../../../scripts/lib/search-improvement.mjs';
import { SITE_ORIGIN } from '../../../../../../scripts/lib/site-identity.mjs';
import { num } from '@/lib/format';

export const dynamic = 'force-dynamic';

/**
 * 検索 ＞ キーワード戦略。クラスター（docs/strategy/11_検索キーワード戦略.md）ごとの推移の表と、
 * 改善候補の帯で表示のある検索語をページ単位に束ねた改善候補（クラスターの絞り込み＋表）、直した改善の実験（直す→本番反映→計測→判定）と週次の処置。
 * 組み立て・帯の境目と表示名・印は scripts/lib/search-opportunities.mjs と search-improvement.mjs（CLI と同じ）。ここは並べるだけ。
 */
type Query = { query: string; position: number; impressions: number };
type Candidate = { page: string; impressions: number; bestPosition: number; queries: Query[]; legacyUrl: boolean; inTarget: boolean; fileable: boolean; experiment: { id: string; phase: string; card: string } | null; lastResult: { id: string; result: string } | null };
type Prev = { impressions: number; clicks: number; top10: number; striking: number; avgPosition: number | null } | null;
type Cluster = { id: string; label: string; queries: number; impressions: number; clicks: number; top10: number; striking: number; avgPosition: number | null; candidates: Candidate[]; candidateTotal: number; previous: Prev };
type Bands = { top: string; striking: string };
type Experiment = { id: string; phase: keyof typeof PHASES; cluster: string; clusterLabel: string; page: string; card: string | null; implementedAt: string | null; change: string | null; queries: number; nextCheck: string | null; measurement: { pre: number | null; post: number | null; verdictHint: string; complete: boolean } | null; result: keyof typeof RESULTS | null };
type Triage = { cluster: string; clusterLabel: string; page: string; impressions: number | null; kind: string; status: 'action' | 'observe'; action?: string; note?: string };
type Result = { period: { startDate: string; endDate: string } | null; previous: { startDate: string; endDate: string } | null; bands: Bands; clusters: Cluster[]; experiments: Experiment[]; triage: Triage[]; quota: { recorded: number; required: number; since: string } | null };

const BASE = '/metrics/search-strategy';
/** 印（candidateMarks の key）と段階（phaseOf）の色。意味は lib が決め、ここは見た目だけ */
const MARK_TONE: Record<string, Tone> = { experiment: 'info', 'legacy-action': 'warn', 'legacy-wait': 'neutral', 'off-target': 'warn', routed: 'info', 'routed-action': 'warn', last: 'neutral', todo: 'neutral' };
const PHASE_TONE: Record<string, Tone> = { filed: 'info', implemented: 'warn', measuring: 'info', 'verdict-due': 'warn', closed: 'good', abandoned: 'neutral' };
const md = (d: string) => d.slice(5).replace('-', '/');
const signed = (d: number) => (d === 0 ? '±0' : `${d > 0 ? '+' : ''}${num(d)}`);

/** 値の横の前期との差（小さく） */
function WithDelta({ value, delta }: { value: string; delta: string | null }) {
  return (
    <>
      {value}
      {delta ? <span className="ml-1.5 text-xs text-muted-foreground">{delta}</span> : null}
    </>
  );
}

function clusterRows(clusters: Cluster[], bands: Bands, experiments: Experiment[]): DataTableRow[] {
  return clusters.map((c) => {
    const p = c.previous;
    const mine = experiments.filter((e) => e.cluster === c.id);
    const open = mine.filter((e) => e.phase !== 'closed' && e.phase !== 'abandoned').length;
    const closed = mine.filter((e) => e.phase === 'closed').length;
    const diff = (now: number, before: number | undefined) => (before == null ? null : signed(now - before));
    return {
      id: c.id,
      values: { cluster: c.label, top10: c.top10, clicks: c.clicks, position: c.avgPosition, open },
      cells: {
        cluster: (
          <DetailSheet trigger={c.label} title={c.label}>
            <DetailList
              items={[
                { label: '表示', value: <WithDelta value={num(c.impressions)} delta={diff(c.impressions, p?.impressions)} /> },
                { label: `${bands.striking}の検索語`, value: <WithDelta value={num(c.striking)} delta={diff(c.striking, p?.striking)} /> },
                { label: '判定済みの実験', value: closed },
                { label: '改善候補', value: <Link href={`${BASE}?tab=candidates&cluster=${c.id}`}>{c.candidateTotal} ページを見る</Link> },
              ]}
            />
          </DetailSheet>
        ),
        top10: <WithDelta value={num(c.top10)} delta={diff(c.top10, p?.top10)} />,
        clicks: <WithDelta value={num(c.clicks)} delta={diff(c.clicks, p?.clicks)} />,
        position: <WithDelta value={c.avgPosition == null ? '—' : `${c.avgPosition}位`} delta={p?.avgPosition != null ? `前 ${p.avgPosition}位` : null} />,
      },
    };
  });
}

const queryLines = (queries: Query[]) => queries.map((q) => `${q.query}（${q.position}位・表示 ${q.impressions}）`);

function candidateRows(pool: (Candidate & { cluster: string })[], title: (path: string) => string): DataTableRow[] {
  return pool.map((p) => {
    const marks = candidateMarks(p) as { key: string; label: string; hint: string }[];
    return {
      id: `${p.cluster}:${p.page}`,
      values: { page: title(p.page), cluster: p.cluster, impressions: p.impressions, best: p.bestPosition, queries: p.queries.length, status: marks.map((m) => m.label).join(' ') },
      cells: {
        page: (
          <DetailSheet trigger={title(p.page)} title={title(p.page)} description={p.cluster}>
            <DetailText title="検索語（順位・表示）" items={queryLines(p.queries)} />
            <DetailList items={[{ label: 'ページ', value: <a href={`${SITE_ORIGIN}${p.page}`} target="_blank" rel="noreferrer">開く</a> }]} />
          </DetailSheet>
        ),
        best: `${p.bestPosition}位`,
        queries: p.queries.length,
        status: (
          <div className="flex flex-wrap gap-1">
            {marks.map((m) => (
              <StatusBadge key={m.label} tone={MARK_TONE[m.key]} title={m.hint}>
                {m.label}
              </StatusBadge>
            ))}
          </div>
        ),
      },
    };
  });
}

const TRIAGE_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'status', label: '処置' },
  { key: 'page', label: 'ページ', wrap: true },
  { key: 'cluster', label: 'クラスター' },
  { key: 'impressions', label: '表示', num: true },
];

function triageRows(items: Triage[], title: (path: string) => string): DataTableRow[] {
  return [...items].sort((a, b) => (a.status === b.status ? (b.impressions ?? 0) - (a.impressions ?? 0) : a.status === 'action' ? -1 : 1)).map((t) => ({
    id: `${t.cluster}:${t.page}`,
    values: { status: t.status === 'action' ? '要処置' : '観察中', page: title(t.page), cluster: t.clusterLabel, impressions: t.impressions },
    cells: {
      status: <StatusBadge tone={t.status === 'action' ? 'warn' : 'neutral'}>{t.status === 'action' ? '要処置' : '観察中'}</StatusBadge>,
      page: (
        <DetailSheet trigger={title(t.page)} title={title(t.page)} description={t.clusterLabel}>
          <DetailText title="処置" items={[t.action]} />
          <DetailText title="メモ" items={[t.note]} />
          <DetailList items={[{ label: 'ページ', value: <a href={`${SITE_ORIGIN}${t.page}`} target="_blank" rel="noreferrer">開く</a> }]} />
        </DetailSheet>
      ),
    },
  }));
}

const EXPERIMENT_COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'page', label: 'ページ', wrap: true },
  { key: 'phase', label: '段階' },
  { key: 'cluster', label: 'クラスター' },
  { key: 'nextCheck', label: '判定できる日' },
  { key: 'result', label: '判定' },
];

function experimentRows(experiments: Experiment[], title: (path: string) => string): DataTableRow[] {
  return experiments.map((e) => {
    const m = e.measurement;
    return {
      id: e.id,
      values: { page: title(e.page), phase: PHASES[e.phase], cluster: e.clusterLabel, nextCheck: e.nextCheck, result: e.result ? RESULTS[e.result] : null },
      cells: {
        page: (
          <DetailSheet trigger={title(e.page)} title={title(e.page)} description={e.clusterLabel}>
            <DetailList
              items={[
                { label: 'ページ', value: <a href={`${SITE_ORIGIN}${e.page}`} target="_blank" rel="noreferrer">開く</a> },
                { label: '改善の日', value: e.implementedAt },
                { label: '計測（前→後）', value: m ? `${m.pre ?? '—'} → ${m.post ?? '—'}（${m.complete ? '確定' : '途中'}・${m.verdictHint}）` : null },
                { label: 'カード', value: e.card },
                { label: '実験番号', value: e.id },
              ]}
            />
            <DetailText title="改善の内容" items={[e.change]} />
          </DetailSheet>
        ),
        phase: <StatusBadge tone={PHASE_TONE[e.phase]}>{PHASES[e.phase]}</StatusBadge>,
      },
    };
  });
}

export default async function SearchStrategyPage({ searchParams }: { searchParams: Promise<{ cluster?: string; tab?: string }> }) {
  const sp = await searchParams;
  const r = buildSearchOpportunities(findRepoRoot(), { maxCandidates: Infinity }) as Result;
  const head = (
    <>
      <PageHead title="検索" sub={r.period ? `Google ${md(r.period.startDate)}〜${md(r.period.endDate)}${r.previous ? `（比較 ${md(r.previous.startDate)}〜${md(r.previous.endDate)}）` : ''}` : undefined} />
      <SearchTabs current={BASE} />
    </>
  );
  if (!r.period) {
    return (
      <>
        {head}
        <p className="text-sm">GSC の検索語×ページ集計が未取得</p>
      </>
    );
  }

  const selected = r.clusters.find((c) => c.id === sp.cluster) ?? null;
  const pool = (selected ? [selected] : r.clusters).flatMap((c) => c.candidates.map((p) => ({ ...p, cluster: c.label })));
  if (!selected) pool.sort((a, b) => b.impressions - a.impressions || a.bestPosition - b.bestPosition);
  const total = r.clusters.reduce((s, c) => s + c.candidateTotal, 0);
  const columns: UpTo5<DataTableColumn> = [
    { key: 'page', label: 'ページ', wrap: true },
    selected ? { key: 'queries', label: '検索語', num: true } : { key: 'cluster', label: 'クラスター' },
    { key: 'impressions', label: '表示', num: true },
    { key: 'best', label: '最良順位', num: true },
    { key: 'status', label: '状態' },
  ];
  const clusterColumns: UpTo5<DataTableColumn> = [
    { key: 'cluster', label: 'クラスター', wrap: true },
    { key: 'top10', label: `${r.bands.top}の語`, num: true },
    { key: 'clicks', label: 'クリック', num: true },
    { key: 'position', label: '平均順位', num: true },
    { key: 'open', label: '改善の実験', num: true },
  ];
  const title = pageTitleOf();

  const TABS = [
    { id: 'clusters', label: `クラスター ${r.clusters.length}` },
    { id: 'triage', label: `週次の処置 ${r.triage.filter((x) => x.status === 'action').length}` },
    { id: 'candidates', label: `改善候補 ${total}` },
    { id: 'experiments', label: `改善の実験 ${r.experiments.length}` },
  ];
  const tab = TABS.some((x) => x.id === sp.tab) ? (sp.tab as string) : 'clusters';

  return (
    <>
      {head}
      <Stack>
        <FilterBar className="mb-0!">
          {TABS.map((x) => (
            <FilterChip key={x.id} active={x.id === tab} href={x.id === 'clusters' ? BASE : `${BASE}?tab=${x.id}`}>
              {x.label}
            </FilterChip>
          ))}
        </FilterBar>

        {tab === 'clusters' && <DataTable key="clusters" columns={clusterColumns} rows={clusterRows(r.clusters, r.bands, r.experiments)} />}

        {tab === 'triage' && (
          <>
            {r.quota && <p className="m-0 text-sm">今週の改善 {r.quota.recorded}/{r.quota.required}</p>}
            <DataTable key="triage" columns={TRIAGE_COLUMNS} rows={triageRows(r.triage, title)} emptyText="処置の要る候補なし" />
          </>
        )}

        {tab === 'candidates' && (
          <>
            <div>
              <FilterSelect
                label="クラスター"
                options={[
                  { label: 'すべて', href: `${BASE}?tab=candidates`, active: !selected, count: total },
                  ...r.clusters.map((c) => ({ label: c.label, href: `${BASE}?tab=candidates&cluster=${c.id}`, active: c.id === selected?.id, count: c.candidateTotal })),
                ]}
              />
            </div>
            <DataTable key={selected?.id ?? 'all'} columns={columns} rows={candidateRows(pool, title)} filter="ページ名・状態で絞り込み" emptyText="候補なし" />
          </>
        )}

        {tab === 'experiments' && (
          <DataTable key="experiments" columns={EXPERIMENT_COLUMNS} rows={experimentRows(r.experiments, title)} filter="ページ名・段階で絞り込み" emptyText="記録した改善なし" />
        )}
      </Stack>
    </>
  );
}
