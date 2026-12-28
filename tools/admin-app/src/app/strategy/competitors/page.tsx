import Link from 'next/link';
import { DataTable, DetailList, DetailSheet, DetailText, FilterSelect, type DataTableColumn, type DataTableRow, type UpTo5, FilterBar, FilterChip } from '@/components/admin';
import { PageHead } from '@/components/ui';
import SectionTabs from '@/components/SectionTabs';
import CompetitorEntityPanel from '@/components/competitor-entity-panel';
import { COURSE_COLUMNS, courseRow } from '@/components/competitor-courses';
import CompetitorPositionsPanel from '@/components/competitor-positions-panel';
import { entityIdResolver, loadCompetitorEntity, loadCompetitorView, loadCourseView, type CompetitorRow } from '@/lib/competitors';
import { loadPositionView } from '@/lib/competitor-positions';
import { num, yen } from '@/lib/format';

export const dynamic = 'force-dynamic';

/**
 * /strategy/competitors — 競合（人が見る画面）。チャネルはサイドバーの枝にせず画面内のタブにする（domains.json navRules）。
 * ココナラは先頭に自社、続けて競合を売上（推定）の多い順に並べ、資格で絞り込む。講座の企業は観測（公式ページの目視）を並べる。
 * ?handle= は 1 社に絞る（イシューマップからのリンク）。組み立ては lib/competitors.ts。
 */
/** 推定値は ≈ を付ける（競合の売上は公開されておらず、累計販売 × 平均単価の推定）。 */
const money = (n: number | null, estimated: boolean) => (n === null ? '—' : `${estimated ? '≈' : ''}${yen(n)}`);
const md = (date: string | null) => {
  if (!date) return '—';
  const [, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${m}/${d}`;
};

const COLUMNS: UpTo5<DataTableColumn> = [
  { key: 'label', label: 'セラー', wrap: true },
  { key: 'services', label: '出品', num: true },
  { key: 'priceMedian', label: '価格の中央値', num: true },
  { key: 'sales', label: '累計販売', num: true },
  { key: 'revenue', label: '売上', num: true },
];

function ChannelNav({ current }: { current?: 'coconala' | 'courses' | 'positions' }) {
  return (
    <FilterBar className="mb-3">
      <FilterChip active={current === 'positions'} href="/strategy/competitors?channel=positions">資格別の立ち位置</FilterChip>
      <FilterChip active={current === 'coconala'} href="/strategy/competitors">ココナラ</FilterChip>
      <FilterChip active={current === 'courses'} href="/strategy/competitors?channel=courses">講座の企業</FilterChip>
    </FilterBar>
  );
}

function CoursesView({ handle, examLabels }: { handle?: string; examLabels: Record<string, string> }) {
  const view = loadCourseView();
  const rows = view.rows.filter((r) => !handle || r.handle === handle);
  const entityId = entityIdResolver();
  return (
    <>
      <PageHead title="競合" sub={view.observedDate ? `観測 ${md(view.observedDate)}` : undefined} />
      <SectionTabs set="market" current="/strategy/competitors" />
      <ChannelNav current="courses" />
      {(handle || view.reading) && (
        <p className="mb-3 flex flex-wrap gap-4 text-sm">
          {handle && <Link href="/strategy/competitors?channel=courses">すべての講座（{view.rows.length}）</Link>}
          {view.reading && (
            <DetailSheet trigger={<span className="underline">読み取れること</span>} title="講座の企業から読み取れること">
              <DetailText title="まとめ" items={[view.reading]} />
            </DetailSheet>
          )}
        </p>
      )}
      <DataTable columns={COURSE_COLUMNS} rows={rows.map((r) => courseRow(r, examLabels, entityId('courses', r.handle)))} />
    </>
  );
}

export default async function CompetitorsPage({ searchParams }: { searchParams: Promise<{ exam?: string; channel?: string; handle?: string; position?: string; entity?: string }> }) {
  const { exam, channel, handle, position, entity } = await searchParams;
  if (entity) {
    const entityView = loadCompetitorEntity(entity);
    return (
      <>
        <PageHead title="競合" sub={entityView?.label ?? entity} />
        <SectionTabs set="market" current="/strategy/competitors" />
        <ChannelNav />
        <CompetitorEntityPanel view={entityView} examLabels={loadCompetitorView().examLabels} />
      </>
    );
  }
  if (channel === 'positions') {
    return (
      <>
        <PageHead title="競合" sub="資格ごとの立ち位置" />
        <SectionTabs set="market" current="/strategy/competitors" />
        <ChannelNav current="positions" />
        <CompetitorPositionsPanel view={loadPositionView()} current={position} />
      </>
    );
  }
  const view = loadCompetitorView();
  if (channel === 'courses') return <CoursesView handle={handle} examLabels={view.examLabels} />;
  const exams = [...new Set(view.rows.flatMap((r) => r.exams))].sort((a, b) =>
    (view.examLabels[a] ?? a).localeCompare(view.examLabels[b] ?? b, 'ja'),
  );
  const entityId = entityIdResolver();
  const rows = view.rows
    .filter((r) => (!exam || r.exams.includes(exam)) && (!handle || r.handle === handle))
    .sort((a, b) => (b.revenueYen ?? -1) - (a.revenueYen ?? -1));

  return (
    <>
      <PageHead title="競合" sub={view.fetchedDate ? `取得 ${md(view.fetchedDate)}` : undefined} />
      <SectionTabs set="market" current="/strategy/competitors" />
      <ChannelNav current="coconala" />
      <div className="mb-3">
        <FilterSelect
          label="資格"
          options={[
            { label: 'すべて', href: '/strategy/competitors', active: !exam, count: view.rows.length },
            ...exams.map((id) => ({
              label: view.examLabels[id] ?? id,
              href: `/strategy/competitors?exam=${encodeURIComponent(id)}`,
              active: exam === id,
              count: view.rows.filter((r) => r.exams.includes(id)).length,
            })),
          ]}
        />
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">データなし</p>
      ) : (
        <DataTable
          key={exam ?? 'all'}
          columns={COLUMNS}
          rows={[
            ...(!handle && (!exam || view.self.exams.includes(exam)) ? [toRow(view.self, view.examLabels, undefined, true)] : []),
            ...rows.map((r) => toRow(r, view.examLabels, entityId('coconala', r.handle))),
          ]}
        />
      )}
    </>
  );
}

/** 自社の行は太字（先頭に置く。他の行と同じ列・同じ並べ替え）。 */
function toRow(r: CompetitorRow, examLabels: Record<string, string>, entityId?: string, self?: boolean): DataTableRow {
  const bold = (node: React.ReactNode) => (self ? <span className="font-semibold">{node}</span> : node);
  const exams = r.exams.map((e) => examLabels[e] ?? e).join('・');
  return {
    id: self ? '__self' : r.handle,
    values: { label: r.label, services: r.services, priceMedian: r.priceMedian, sales: r.sales, revenue: r.revenueYen },
    cells: {
      label: bold(
        <DetailSheet trigger={r.label} title={r.label}>
          <DetailList
            items={[
              { label: '資格', value: exams },
              { label: '価格', value: `最低 ${yen(r.priceMin)}・中央 ${yen(r.priceMedian)}・最高 ${yen(r.priceMax)}` },
              { label: '販売の増分', value: r.salesDelta === null ? '新規' : `+${r.salesDelta}（${md(r.baseDate)}〜）` },
              { label: '売上の増分', value: r.revenueDeltaYen === null ? '—' : `+${money(r.revenueDeltaYen, r.revenueEstimated)}` },
              { label: '評価', value: r.rating ?? '—' },
              { label: 'ココナラ', value: self ? null : <a href={`https://coconala.com/users/${r.handle}`} target="_blank" rel="noreferrer">ページを開く</a> },
              { label: 'まとめ', value: entityId ? <Link href={`/strategy/competitors?entity=${encodeURIComponent(entityId)}`}>この相手のすべて</Link> : null },
            ]}
          />
          <DetailText title="変化" items={r.changes} />
        </DetailSheet>,
      ),
      services: bold(r.services ?? '—'),
      priceMedian: bold(yen(r.priceMedian)),
      sales: bold(num(r.sales)),
      revenue: bold(
        <>
          {money(r.revenueYen, r.revenueEstimated)}
          {r.partial && <span className="text-xs text-muted-foreground">（一部）</span>}
        </>,
      ),
    },
  };
}
