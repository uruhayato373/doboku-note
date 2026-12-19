import { readDatasetFile, readDataset, readDatasetIf, readLatest } from '../../../../scripts/lib/dataset-io.mjs';
import { jstDayOf as jst } from '../../../../scripts/lib/jst-date.mjs';
import { listReports } from '../../../../scripts/lib/metric-reports.mjs';
import { getAllDocsMeta } from '../../../../src/lib/docs';
import { getPublicDocPath } from '../../../../src/lib/content-routes';
import { isCareerDoc } from '../../../../src/lib/doc-classifier';
import { repoPath } from './repo-root';

type Hit = { destination?: string; productId?: string; page: string; placement: string; label: string; eventName: string; eventCount: number };
type Order = { site: string; program: string | null; clickedAt: string; page: string | null; status: string; revenueYen: number | null };
type Program = { vertical?: string; asps: { moshimo?: { promotionId?: string } } };
type Counts = { impressions: number; clicks: number };
type Sale = { count: number; approved: number; cancelled: number; yen: number | null };
type Period = { startDate: string; endDate: string; truncated?: boolean; limited?: boolean };
function pathOf(s: string) {
  const path = s.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  // A8のpageは復号済み、GA4のpageLocationはURL表記。予約文字は区切りとして復号しない。
  try { return decodeURI(path); } catch { return path; }
}
const emptySale = (): Sale => ({ count: 0, approved: 0, cancelled: 0, yen: 0 });

/** 集計済みの成果明細はクリック日で照合。案件名・時刻の一致だけではページに帰属させない。 */
export function performanceByPath(rows: Hit[] | undefined, period: Period | undefined,
  orders: Order[] | undefined, target: string, career: Set<string>) {
  const byPath = new Map<string, Map<string, Counts>>();
  const a8Clicks = new Map<string, number>();
  const sales = new Map<string, Sale>();
  const unknown = emptySale();
  const complete = !!period && !period.truncated && !period.limited && !!rows?.length;
  for (const row of rows ?? []) {
    if (!['affiliate_cta_impression', 'affiliate_cta_click'].includes(row.eventName)) continue;
    const path = pathOf(row.page);
    const slots = byPath.get(path) ?? new Map<string, Counts>();
    const asp = row.destination === 'a8' || row.destination === 'moshimo' ? row.destination : 'ASP未記録';
    const key = [row.placement, row.label, asp, row.productId === '(not set)' ? '' : row.productId].filter(Boolean).join(' / ');
    const pair = slots.get(key) ?? { impressions: 0, clicks: 0 };
    if (row.eventName === 'affiliate_cta_click') {
      pair.clicks += row.eventCount;
      if (asp === 'a8') a8Clicks.set(path, (a8Clicks.get(path) ?? 0) + row.eventCount);
    } else pair.impressions += row.eventCount;
    slots.set(key, pair);
    byPath.set(path, slots);
  }
  if (period) for (const order of orders ?? []) {
    if (order.site !== target || !order.program || !career.has(order.program) || !Number.isFinite(Date.parse(order.clickedAt))) continue;
    const day = jst(order.clickedAt);
    if (day < period.startDate || day > period.endDate) continue;
    const path = order.page?.startsWith('/') && !order.page.startsWith('//') ? pathOf(order.page) : null;
    const sale = path ? sales.get(path) ?? emptySale() : unknown;
    sale.count++;
    if (order.status === '確定') {
      sale.approved++;
      sale.yen = sale.yen != null && order.revenueYen != null ? sale.yen + order.revenueYen : null;
    } else if (order.status === 'キャンセル') sale.cancelled++;
    if (path) sales.set(path, sale);
  }
  function forPage(path: string, visited = false) {
    const slots = [...(byPath.get(pathOf(path)) ?? [])];
    const tracked = sales.get(pathOf(path));
    const sale = tracked && !tracked.approved && tracked.count > tracked.cancelled ? { ...tracked, yen: null } : tracked;
    const total = (key: keyof Counts) => slots.reduce((sum, [, pair]) => sum + pair[key], 0);
    // 未取得・打切り・観測行なしはゼロと区別する。部分取得では実際にあった件数だけを示す。
    const observed = (n: number) => n || (complete && (slots.length || visited) ? 0 : null);
    const impressions = observed(total('impressions'));
    const clicks = observed(total('clicks'));
    return { slots, impressions, clicks, a8Clicks: a8Clicks.get(path) ?? null, ctr: complete && impressions && clicks != null ? clicks / impressions : null,
      conversions: sale?.count ?? null, sale };
  }
  return { byPath, sales, unknown, forPage, complete };
}

type Stage = { id: string; status: string };
type Run = { startedAt: string; stages: Stage[] };
type Promo = { programId: string; programName: string; clicks: number; conversions: number; approved: number; revenueYen: number };

export function getPerformance(stamp?: string) {
  const root = repoPath();
  const reports = listReports(root, 'ga4.affiliate-by-page', { windowKind: 'days' });
  const report = reports.find(r => r.stamp === stamp) ?? reports[0];
  const period = report?.data.meta as Period | undefined;
  const programs: Record<string, Program> = readDataset(root, 'affiliate.catalog').programs;
  const career = Object.entries(programs).filter(([, p]) => p.vertical?.endsWith('-career'));
  const target = readDataset(root, 'config.a8-report-automation').a8.targetSite;
  const log = readDatasetIf(root, 'a8.report-log');
  const run = readDatasetIf(root, 'a8.ui-last-run');
  const runs: Run[] = readDatasetIf(root, 'state.weekly-collect')?.runs ?? [];
  const last = runs.slice().reverse().find(r => r.stages.some(s => s.id === 'a8'));
  const latest = readLatest(root, 'moshimo.reports')?.data;
  const promoIds = new Set(career.map(([, p]) => p.asps.moshimo?.promotionId).filter(Boolean));
  const promos: Promo[] = latest?.source?.site === target
    ? latest.records.filter((p: Promo) => promoIds.has(String(p.programId))) : [];
  const stats = performanceByPath(report?.data.rows, period, log?.conversions, target, new Set(career.map(([id]) => id)));
  const pageReport = report && readDatasetFile(root, report.file).reports?.page;
  const visits = new Map<string, number>();
  if (period && pageReport?.meta?.startDate === period.startDate && pageReport.meta.endDate === period.endDate &&
      pageReport.meta.japanOnly === report.data.meta.japanOnly && !pageReport.meta.truncated) {
    for (const row of pageReport.rows) visits.set(pathOf(row.page), row.sessions);
  }
  const docs = new Map(getAllDocsMeta().filter(d => d.published !== false).map(d => [pathOf(getPublicDocPath(d.slug)), d]));
  const paths = new Set([...docs.keys(), ...stats.byPath.keys(), ...stats.sales.keys()]);
  const pages = [...paths].map(path => {
    const doc = docs.get(path);
    const sessions = visits.get(path) ?? null;
    return { path, article: !!doc, modified: doc?.dateModified ?? doc?.publishedAt, title: doc?.title ?? path, category: doc?.category ?? '', career: !!doc && isCareerDoc(doc),
      sessions, ...stats.forPage(path, sessions != null && sessions > 0) };
  });
  const collected = run?.collectedAt ? jst(run.collectedAt) : null;
  return { pages, complete: stats.complete, unknown: stats.unknown, period, stamp: report?.stamp,
    periods: reports.map(r => ({ stamp: r.stamp, start: r.data.meta.startDate, end: r.data.meta.endDate, collected: r.file.split('/').pop()?.slice(0, 10) })),
    a8: { available: Array.isArray(log?.conversions), collected, provisional: !collected || !period || collected <= period.endDate,
      partial: run?.status === 'partial', last: last ? jst(last.startedAt) : null,
      failed: last?.stages.find(s => s.id === 'a8')?.status === 'failed' },
    promos, promoPeriod: latest?.period, promoDate: latest?.fetchedAt ? jst(latest.fetchedAt) : null };
}
