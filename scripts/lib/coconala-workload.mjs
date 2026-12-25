/**
 * coconala-workload.mjs — 添削の作業時間・再提出・返却期限を、単発と月額に分けて件数と中央値だけで集計する（純関数）
 * 読み手: scripts/coconala/coconala-workload-summary.mjs・tests/coconala-workload.test.mjs。
 * 入力は orders.json の orders[]。1 本ごとの記録は works[]（受領・返却期限・返却・分）。
 * 読み違えを防ぐ約束:
 *   - 分の未記入（null・欄なし）と 0 分は別に数える。未記入を平均・中央値に入れない
 *   - 返信期限（replyDueAt＝購入後に連絡しないと自動キャンセル）と返却期限（works[].dueAt）は別物。返信期限で遅れを判定しない
 *   - 未返却は「期限内で作業中」「期限超過」「期限の記録なし」に分け、期限の記録が無いものを遅れなしと読まない
 *   - 実測が MIN_SAMPLE 件未満の群は中央値を出さない（少数の 1 件が誰の取引か分かるのを防ぐ・枠の判断にも足りない）
 */
import { median } from './stats.mjs';

export const MIN_SAMPLE = 3;

const emptyGroup = () => ({
  orders: 0, ordersWithoutWorks: 0, works: 0, resubmits: 0,
  minutes: { recorded: 0, zero: 0, missing: 0, median: null },
  returned: { onTime: 0, late: 0, dueMissing: 0 },
  open: { withinDue: 0, overdue: 0, dueMissing: 0 },
});

/**
 * @param {object[]} orders 添削・診断の受注（PDF 商品は呼ぶ側で除く）
 * @param {{isMonthly: (order: object) => boolean, now: Date, from?: string, to?: string}} opts 期間は販売日（両端を含む）
 */
export function summarizeWorkload(orders, { isMonthly, now, from = '0000-00-00', to = '9999-99-99' }) {
  const groups = { single: emptyGroup(), monthly: emptyGroup() };
  const minutes = { single: [], monthly: [] };
  for (const order of orders ?? []) {
    if (order.date < from || order.date > to) continue;
    const key = isMonthly(order) ? 'monthly' : 'single';
    const g = groups[key];
    g.orders++;
    const works = order.works ?? [];
    // 受注の欄だけに分がある旧形式は 1 本として分だけ数える（期限は分からない）
    const rows = works.length ? works : Number.isInteger(order.tensakuMinutes) ? [{ kind: 'first', minutes: order.tensakuMinutes, returnedAt: order.deliveredAt, dueAt: null }] : [];
    if (!rows.length) g.ordersWithoutWorks++;
    for (const w of rows) {
      g.works++;
      if (w.kind === 'resubmit') g.resubmits++;
      if (Number.isInteger(w.minutes)) {
        g.minutes.recorded++;
        if (w.minutes === 0) g.minutes.zero++;
        minutes[key].push(w.minutes);
      } else g.minutes.missing++;
      const due = w.dueAt ? Date.parse(w.dueAt) : null;
      if (w.returnedAt) g.returned[due == null ? 'dueMissing' : Date.parse(w.returnedAt) > due ? 'late' : 'onTime']++;
      else g.open[due == null ? 'dueMissing' : now.getTime() > due ? 'overdue' : 'withinDue']++;
    }
  }
  for (const key of Object.keys(groups)) {
    const sample = minutes[key];
    groups[key].minutes.median = sample.length >= MIN_SAMPLE ? median(sample) : null;
    groups[key].judged = sample.length >= MIN_SAMPLE;
  }
  return groups;
}
