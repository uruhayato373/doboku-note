import { currentRecords, records } from '../../../../scripts/lib/business-direction.mjs';
import { readDataset, readDatasetIf } from '../../../../scripts/lib/dataset-io.mjs';
import { datasetPath } from '../../../../scripts/lib/datasets.mjs';
import { readJsonIf } from '../../../../scripts/lib/json-io.mjs';
import { loadMonthReceipts } from '../../../../scripts/lib/net-receipts-ledger.mjs';
import { qualificationShortLabel } from '../../../../scripts/lib/qualification-names.mjs';
import { qualificationReceipts } from '../../../../scripts/lib/qualification-receipts.mjs';
import { judgeFromRoot } from '../../../../scripts/lib/search-monitor-io.mjs';
import { loadAutomations } from './automations';
import type { KpiView } from './kpi-tree';
import { findRepoRoot } from './repo-root';

/**
 * revenue-home.ts — トップの「月の収支」「資格別の流れ」「要対応」の表示モデル。
 * 数え直しはしない（事業レポートのセル・qualification-receipts・検索の監視・土曜の収集の判定をそのまま使う）。
 * 取れていない値は null のまま渡す（0 と書かない）。
 */

export type FlowRow = {
  id: string;
  label: string;
  /** 自然検索のユーザーと note 案内のクリック。資格別に計測しているのは重点資格だけで、ほかは null */
  visitors: number | null;
  ctaClicks: number | null;
  /** note の販売件数と、全チャネルの手取り */
  noteSales: number | null;
  receipts: number | null;
};

export type MonthClose = {
  month: string;
  receipts: number | null;
  cost: number | null;
  /** 受取と費用がそろったときだけ出す */
  balance: number | null;
  adsense: { value: number; period: { startDate: string; endDate: string } } | null;
  /** 確定報酬。partial は、画面で観測した案件だけの合計（もしも）を含むとき */
  affiliate: { value: number; partial: boolean } | null;
  flow: FlowRow[];
};

type Receipts = { rows: { id: string; noteSales: number; total: number }[]; affiliateApprovedYen: number; affiliatePartial: string[] };

/** 月の収支と資格別の流れ。view は同じ月の loadKpiView の戻り値。 */
export function loadMonthClose(view: KpiView): MonthClose {
  const root = findRepoRoot();
  const month = view.month;
  const cell = (metric: string, scope: string) => view.groups.flatMap((g) => g.rows).find((r) => r.id === metric)?.cells[scope]?.value ?? null;
  const receipts = view.receipts ?? view.receiptsLive.total;
  const cost = cell('costYen', 'all');

  const ledger = readJsonIf(root, datasetPath('business.product-sales', { month }));
  const lineup = readDatasetIf(root, 'config.product-lineup') as object | null;
  const products = (readDatasetIf(root, 'config.products') as { products: unknown[] } | null)?.products;
  const byQual = ledger && lineup && products
    ? (qualificationReceipts({ ledger, receipts: loadMonthReceipts(root, month), lineup, products: products as never[] }) as Receipts)
    : null;

  const registry = readDataset(root, 'config.qualification-registry');
  const labelOf = (id: string) => (id === 'multiple' ? '複数資格' : id === 'unclassified' ? '未分類' : (qualificationShortLabel(registry, id) as string));
  const focus = view.scopes.filter((s) => s.id !== 'all');
  const sold = new Map((byQual?.rows ?? []).map((r) => [r.id, r]));
  const sellers = [...sold.values()].filter((r) => r.total !== 0 || r.noteSales !== 0).map((r) => r.id);
  const ids = [...new Set([...sellers, ...focus.map((s) => s.id)])];
  const flow = ids
    .map((id): FlowRow => ({
      id,
      label: labelOf(id),
      visitors: cell('organicUsers', id),
      ctaClicks: cell('noteCtaClicks', id),
      noteSales: byQual ? sold.get(id)?.noteSales ?? 0 : null,
      receipts: byQual ? sold.get(id)?.total ?? 0 : null,
    }))
    .sort((a, b) => (b.receipts ?? 0) - (a.receipts ?? 0));

  // AdSense はサイト全体の最新の計測。月の値が無い間は週の値を期間つきで出し、月へ換算しない
  const ad = (currentRecords(records(root), 'measurement') as { qualification: string; period: { startDate: string; endDate: string }; values: Record<string, number | null> }[])
    .filter((r) => r.qualification === 'all' && typeof r.values?.adsenseRevenue === 'number')
    .sort((a, b) => b.period.endDate.localeCompare(a.period.endDate))[0];

  return {
    month,
    receipts,
    cost,
    balance: receipts != null && cost != null ? receipts - cost : null,
    adsense: ad ? { value: ad.values.adsenseRevenue as number, period: ad.period } : null,
    affiliate: byQual && ['a8', 'moshimo'].every((d) => ['measured', 'partial'].includes(ledger.coverage?.[d]?.status))
      ? { value: byQual.affiliateApprovedYen, partial: byQual.affiliatePartial.length > 0 }
      : null,
    flow,
  };
}

export type HomeAlert = { id: string; tone: 'bad' | 'warn'; label: string; text: string; href: string };

type Monitor = {
  data: { issues: { source: string; detail: string }[] };
  stopped: { name: string; label: string; end: string }[];
  open: { id: string; openedEnd: string; latest: { clicksPct?: number | null } }[];
};

/** 人が見るべき異常だけ。読めなかった材料も「判定できない」として出す（異常なしと読み替えない）。 */
export function homeAlerts(): HomeAlert[] {
  const out: HomeAlert[] = [];
  try {
    const m = judgeFromRoot(findRepoRoot()) as Monitor;
    for (const i of m.open) {
      const pct = i.latest.clicksPct;
      out.push({ id: i.id, tone: 'bad', label: '検索', text: `${i.openedEnd} から低下が続く${pct == null ? '' : `（クリック ${pct > 0 ? '+' : ''}${pct.toFixed(0)}%）`}`, href: '/metrics/gsc' });
    }
    for (const s of m.stopped) out.push({ id: s.name, tone: 'bad', label: '計測', text: `${s.label}が ${s.end} まで 0`, href: '/metrics/ga4' });
    for (const i of m.data.issues) out.push({ id: i.source + i.detail, tone: 'bad', label: '計測', text: `${i.source} ${i.detail}`, href: '/metrics/gsc' });
  } catch {
    out.push({ id: 'search-unknown', tone: 'warn', label: '検索', text: '判定できない', href: '/metrics/gsc' });
  }
  const { collect } = loadAutomations();
  if (!collect) out.push({ id: 'collect-unknown', tone: 'warn', label: '収集', text: '土曜の収集の記録が無い', href: '/ops/mac' });
  else {
    const failed = collect.stages.filter((s) => s.status === 'failed');
    if (failed.length) out.push({ id: 'collect', tone: 'bad', label: '収集', text: `${failed.length} 件が失敗: ${failed.map((s) => s.title).join('、')}`, href: '/ops/mac' });
  }
  return out;
}
