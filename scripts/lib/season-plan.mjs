/**
 * 重点資格×試験区分の季節別の表、30・60・90日の着手項目、前年同週の比較（J2）。
 * 日付は台帳に無ければ出さない。観測の無い期間は 0 にせず null。
 */
import { productState } from './lineup-gaps.mjs';
import { addDays, phasesFor } from './revenue-calendar.mjs';

// 表の区分の表示名（起点の日程の種類で決まる）
const SECTION_LABELS = { first: '第一次検定', second: '第二次検定', written: '筆記', oral: '口頭', applicationDeadline: '申込', cbtStart: 'CBT 試験' };

const dayDiff = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** 表の 1 行ごとに、次の試験日・申込締切・需要期・既刊の件数・判断日を出す。未発表は null */
export function seasonRows({ config, calendar, products, today }) {
  return (config.seasonRows ?? []).map((row) => {
    const events = calendar?.exams?.[row.qualification]?.events ?? {};
    const future = (id) => (events[id]?.date && events[id].date >= today ? events[id].date : null);
    const date = future(row.examEvent);
    const target = (config.targets ?? []).find((t) => t.qualification === row.qualification && t.examEvent === row.examEvent);
    const phase = (name) => (date && target ? phasesFor(target, date).find((p) => p.phase === name).date : null);
    return {
      ...row,
      section: SECTION_LABELS[row.examEvent] ?? row.examEvent,
      date,
      deadline: future('applicationDeadline') ?? future('firstOnlyApplicationDeadline'),
      peak: phase('peak-start') ? `${phase('peak-start')}〜${phase('peak-end')}` : null,
      judgment: phase('judgment'),
      selling: (products ?? []).filter((p) => p.qualification === row.qualification && p.stage === row.stage && productState(p).label === '販売中').length,
    };
  });
}

/** 判断期限が今日から 30・60・90 日以内の項目。過ぎたものは overdue に残す */
export function horizonBuckets(items, today) {
  const buckets = { overdue: [], 30: [], 60: [], 90: [], later: [] };
  for (const item of items ?? []) {
    const days = dayDiff(today, item.decideBy);
    buckets[days < 0 ? 'overdue' : days <= 30 ? '30' : days <= 60 ? '60' : days <= 90 ? '90' : 'later'].push(item);
  }
  return buckets;
}

/** 直近の完了した 4 週（月〜日）と、前年の同じ曜日の 4 週 */
export function sameWeeks(today, weeks = 4) {
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  const endDate = addDays(today, -weekday - 1);
  const current = { startDate: addDays(endDate, -7 * weeks + 1), endDate };
  const shift = (p, days) => ({ startDate: addDays(p.startDate, days), endDate: addDays(p.endDate, days) });
  return { current, previousYear: shift(current, -364), previous: shift(current, -7 * weeks) };
}

const saleKey = (s) => [s.date, s.productId, s.buyerId, s.receipt, s.price].join('\u0000');

/**
 * 1 期間の販売を資格ごとに数える。同じ記録の重複は 1 回、返金は件数と額から引く。
 * 記録の始まる前にかかる期間は null（観測なし。0 件ではない）。
 * @param {{ sales: object[], classify: (productId: string) => string, period: {startDate: string, endDate: string} }} input
 */
export function periodSales({ sales, classify, period }) {
  const rows = [...new Map((sales ?? []).map((s) => [saleKey(s), s])).values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const recordStart = rows.length ? String(rows[0].date).slice(0, 10) : null;
  if (!recordStart || recordStart > period.startDate) return null;
  const bought = new Set();
  const out = new Map();
  for (const s of rows) {
    const day = String(s.date).slice(0, 10);
    const who = s.buyerId ? `${s.buyerId}\u0000${s.productId}` : null;
    const refunded = s.refunded === true || Number(s.price) < 0;
    const rebuy = !refunded && who !== null && bought.has(who);
    if (who && !refunded) bought.add(who);
    if (day < period.startDate || day > period.endDate) continue;
    const key = classify(s.productId);
    const t = out.get(key) ?? { count: 0, yen: 0, refunds: 0, rebuys: 0, products: {} };
    const yen = refunded ? -Math.abs(Number(s.price) || 0) : Number(s.price) || 0;
    t.count += refunded ? -1 : 1;
    t.yen += yen;
    t.refunds += refunded ? 1 : 0;
    t.rebuys += rebuy ? 1 : 0;
    t.products[s.productId] = (t.products[s.productId] ?? 0) + (refunded ? -1 : 1);
    out.set(key, t);
  }
  return out;
}

/** 資格ごとの今期・前年同週・直前 4 週。keepRate を掛けた受取は見込で、確定月の実績ではない */
export function compareSales({ sales, classify, today, qualifications, keepRate }) {
  const periods = sameWeeks(today);
  const of = Object.fromEntries(Object.entries(periods).map(([k, period]) => [k, periodSales({ sales, classify, period })]));
  const empty = { count: 0, yen: 0, refunds: 0, rebuys: 0, products: {} };
  const rows = qualifications.map((q) => {
    const value = (key) => (of[key] ? of[key].get(q) ?? empty : null);
    const [current, previousYear, previous] = [value('current'), value('previousYear'), value('previous')];
    return {
      qualification: q, current, previousYear, previous,
      expectedNetYen: current ? Math.round(current.yen * keepRate) : null,
      declined: current && previous ? Object.keys(previous.products).filter((id) => (current.products[id] ?? 0) < previous.products[id]) : null,
    };
  });
  return { periods, rows };
}

/**
 * 季節別の 1 行に足す直接費と制作の負担。事業の計測記録（資格別の costYen・workMinutes）があれば実績、
 * 無ければ試算の仮定（perHour の受注 1 件あたり）を見込みとして出す。どちらも無ければ「未記録」（0 にしない）。
 * @param {{ qualification: string, stage: string }} row
 * @param {{ measurements: object[], perHour: object[], products: object[], groups: Record<string, {members: string[]}> }} input
 */
export function seasonBurden(row, { measurements, perHour, products, groups }) {
  const covers = (q) => q === row.qualification || (groups?.[q]?.members ?? []).includes(row.qualification);
  const assumed = (perHour ?? []).filter((entry) => {
    const product = (products ?? []).find((p) => p.id === entry.productId);
    return product && product.stage === row.stage && covers(product.qualification);
  });
  const cell = (metric, recorded, estimate) => {
    const latest = (measurements ?? [])
      .filter((r) => r.qualification === row.qualification && typeof r.values?.[metric] === 'number')
      .sort((a, b) => String(b.period.endDate).localeCompare(String(a.period.endDate)))[0];
    if (latest) {
      const basis = latest.coverage === 'complete' ? '確定' : '一部の記録';
      return { basis, text: `${recorded(latest.values[metric])}（資格全体・${latest.period.startDate}〜${latest.period.endDate}・${basis}）` };
    }
    const parts = assumed.map((entry) => ({ name: entry.name, text: estimate(entry) }));
    if (!parts.some((p) => p.text !== null)) return { basis: '未記録', text: '未記録' };
    return { basis: '見込み', text: parts.map((p) => `${p.name} ${p.text ?? '未記録'}`).join('、') };
  };
  const yen = (v) => `¥${v.toLocaleString('ja-JP')}`;
  const hours = (minutes) => `${Math.round(minutes / 6) / 10} 時間`;
  const directCost = cell('costYen', yen, (e) => (typeof e.variableYen === 'number' ? `受注1件 ${yen(e.variableYen)}` : null));
  const workload = cell('workMinutes', hours, (e) => (typeof e.minutes === 'number' ? `受注1件 ${hours(e.minutes)}` : null));
  return { directCost, workload, basis: `直接費: ${directCost.basis}／負担: ${workload.basis}` };
}
