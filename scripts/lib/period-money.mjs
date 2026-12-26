/**
 * period-money.mjs — SNS の集計と同じ期間（7 日・28 日）の外部販売・広告収益・受取額の別表。
 * 合計の値だけを返し、購入者や投稿には結び付けない。期間に分けられない・取れていないものは null（0 にしない）。
 * 読み手: scripts/reports/report-sns-funnel.mjs（画面にだけ出す）。
 */
import { periodSales } from './season-plan.mjs';
import { todayJst } from './jst-date.mjs';

const UNSPLITTABLE = 'この期間に分けられない';
const dayOf = (value) => (!value ? null : value.includes('T') ? todayJst(new Date(value)) : value.slice(0, 10));

/** 台帳の取得日と期間の関係。取得が期間より前なら未取得、途中ならそこまで */
function ledger(asOf, period, value, note) {
  if (!asOf || asOf < period.startDate) return { value: null, note: '未取得' };
  return { value: value(), note: asOf < period.endDate ? `${note}・${asOf} までの記録` : note };
}
const undated = (count) => (count ? `・日付の無い ${count} 件は${UNSPLITTABLE}` : '');

/**
 * @param {{ period: {startDate: string, endDate: string}, adRevenue: number|null, noteSales: object|null, coconalaRevenue: object|null, kdpRoyalties: object|null }} input
 * @returns {{ item: string, value: number|null, note: string }[]}
 */
export function periodMoney({ period, adRevenue, noteSales, coconalaRevenue, kdpRoyalties }) {
  const inPeriod = (day) => day >= period.startDate && day <= period.endDate;

  const sales = noteSales?.sales ?? [];
  const dated = sales.filter((s) => s.date);
  const byKey = periodSales({ sales: dated, classify: () => 'all', period });
  const note = byKey
    ? ledger(dayOf(noteSales.updatedAt), period, () => byKey.get('all')?.yen ?? 0, `手数料控除前${undated(sales.length - dated.length)}`)
    : { value: null, note: noteSales ? '記録の開始前を含む' : '未取得' };

  const rows = coconalaRevenue?.rows ?? [];
  const coconala = ledger(dayOf(coconalaRevenue?.fetchedAt), period,
    () => rows.filter((r) => r.closedAt && inPeriod(r.closedAt.slice(0, 10))).reduce((sum, r) => sum + r.netYen, 0),
    `手数料控除後・クローズ日${undated(rows.filter((r) => !r.closedAt).length)}`);

  return [
    { item: '広告収益（GA4 の推定）', value: adRevenue, note: adRevenue === null ? '未取得' : 'GA4 の日付' },
    { item: 'note の販売額', ...note },
    { item: 'note の受取額', value: null, note: `${UNSPLITTABLE}（手数料控除後は月の合計だけ）` },
    { item: 'ココナラの受取額', ...coconala },
    { item: 'KDP の受取額', value: null, note: kdpRoyalties ? `${UNSPLITTABLE}（月ごとの記録だけ）` : '未取得' },
  ];
}
