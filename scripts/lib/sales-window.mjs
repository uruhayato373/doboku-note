/**
 * sales-window.mjs — note の販売を、期間 × 商品の形式で数え、2 つの期間を並べる（純関数）。
 * ---------------------------------------------------------------------------
 * 形式は 単品 / 年度セット / 全年度マガジン / パック / 会員。未確定の月にかかる期間は complete:false で返す（0 と読ませない）。
 * 読み手: scripts/reports/compare-note-sales.mjs（npm run compare-note-sales）・repeat-purchase.mjs。
 * ---------------------------------------------------------------------------
 */
import { addDays } from './review-week.mjs';

/** 期間にかかる月（YYYY-MM）の一覧 */
export function monthsBetween(from, to) {
  const out = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7); ) {
    out.push(m);
    const [y, mo] = m.split('-').map(Number);
    m = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  }
  return out;
}

export const FORM_LABELS = { single: '単品', yearSet: '年度セット', magazine: '全年度・テーマ別マガジン', pack: 'パック', membership: '会員' };

/** 販売 1 件の形式。商品の正本に結びつけばその tier、結びつかない単品記事・会員は台帳の type */
export function saleForm(sale, product) {
  if (product && /-r\d{2}-set$/.test(product.id)) return 'yearSet';
  const tier = product?.tier ?? sale.type;
  return tier === 'article' ? 'single' : tier;
}

export const windowDays = (w) => Math.round((Date.parse(w.endDate) - Date.parse(w.startDate)) / 86400000) + 1;

/** 期間がすべて確定した月に入っているか。台帳に無い月・未確定の月を返す */
export const unsettledMonths = (w, months) => monthsBetween(w.startDate, w.endDate).filter((m) => months?.[m]?.finalized !== true);

/** @returns {{ window: any, days: number, complete: boolean, unsettled: string[], forms: Record<string, { count: number, amountYen: number }>, total: { count: number, amountYen: number } }} */
export function salesByForm({ sales, months, window, include, formOf }) {
  const forms = {};
  const total = { count: 0, amountYen: 0 };
  for (const s of sales) {
    if (s.date < window.startDate || s.date > window.endDate || !include(s)) continue;
    const f = (forms[formOf(s)] ??= { count: 0, amountYen: 0 });
    for (const t of [f, total]) { t.count++; t.amountYen += Number(s.price) || 0; }
  }
  const unsettled = unsettledMonths(window, months);
  return { window, days: windowDays(window), complete: unsettled.length === 0, unsettled, forms, total };
}

/** 前年同期間。台帳の開始日より前にかかる分は切り詰め、切り詰めたことを返す（取得前を 0 と読まない） */
export function priorYearWindow(window, ledgerFrom) {
  const back = (d) => `${Number(d.slice(0, 4)) - 1}${d.slice(4) === '-02-29' ? '-02-28' : d.slice(4)}`;
  const full = { startDate: back(window.startDate), endDate: back(window.endDate) };
  if (full.endDate < ledgerFrom) return { window: null, truncated: true };
  if (full.startDate >= ledgerFrom) return { window: full, truncated: false };
  // 比べる相手も同じ日数になるよう、当年側も同じ月日から数える
  return { window: { startDate: ledgerFrom, endDate: full.endDate }, truncated: true, alignedStart: `${window.startDate.slice(0, 4)}${ledgerFrom.slice(4)}` };
}

/** 試験日から数えた週（1 = 試験日の前日〜7日前）ごとの販売。試験日当日以降は含めない */
export function salesByWeeksToExam({ sales, months, examDate, weeks, include, formOf, ledgerFrom, today }) {
  return Array.from({ length: weeks }, (_, i) => {
    const w = { startDate: addDays(examDate, -7 * (i + 1)), endDate: addDays(examDate, -7 * i - 1) };
    if (w.startDate < ledgerFrom || w.startDate > today) return { week: i + 1, window: w, measured: false };
    return { week: i + 1, measured: true, ...salesByForm({ sales, months, window: w, include, formOf }) };
  });
}
