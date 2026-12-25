/**
 * repeat-purchase.mjs — 初回購入のあと、同じ資格の教材を別の日に買い足した人の割合と、形式の移り方を数える（純関数）。
 * ---------------------------------------------------------------------------
 * 入力は note の販売台帳（note.sales の sales）。個人別の結果は返さず、人数だけを返す。
 *
 * 数え方:
 *   - 単位は「購入者 × 資格」。ゲスト（同じ人か分からない）・会員費（毎月の自動更新）・複数資格/未分類の商品は除き、除いた件数を返す
 *   - 初回は台帳の中での最初の購入日。台帳の開始日より前の購入は見えない（ledgerFrom を一緒に出す）
 *   - 窓は初回日の翌日から N 日目まで。同じ日の複数購入は順序が分からないので、買い足しに数えず sameDay に分ける
 *   - 分母は、窓の末日まで確定した月に入っている人だけ。末日が未確定の人は waiting（打切り）に出し、0 と数えない
 *   - 途中に確定していない月（欠測）がある窓も waiting
 *   - 人数が minGroup 未満の行はまとめるか伏せる（読み手: npm run qualification-receipts）
 * ---------------------------------------------------------------------------
 */
import { addDays } from './review-week.mjs';
import { monthsBetween } from './sales-window.mjs';

export const REPEAT_WINDOWS = [7, 30, 60];
export const MIN_GROUP = 5;
const GUEST = 'guest';

/** 購入者×資格ごとの購入日と形式。除いた件数も返す */
function groupByBuyer(sales, { qualificationOf, tierOf }) {
  const excluded = { guest: 0, membership: 0, noQualification: 0, duplicate: 0 };
  const seen = new Set();
  const groups = new Map();
  for (const s of sales) {
    if (!s.buyerId || s.buyerId === GUEST) { excluded.guest++; continue; }
    if (s.type === 'membership') { excluded.membership++; continue; }
    const qualification = qualificationOf(s);
    if (qualification === 'multiple' || qualification === 'unclassified') { excluded.noQualification++; continue; }
    // 同じ人が同じ商品を同じ日に 2 行持つのは取得の重複（note は同じ記事を 2 度買えない）
    const row = JSON.stringify([s.buyerId, s.productId, s.date]);
    if (seen.has(row)) { excluded.duplicate++; continue; }
    seen.add(row);
    const key = JSON.stringify([s.buyerId, qualification]);
    const g = groups.get(key) ?? { qualification, days: new Map() };
    g.days.set(s.date, (g.days.get(s.date) ?? new Set()).add(tierOf(s)));
    groups.set(key, g);
  }
  return { groups: [...groups.values()], excluded };
}

const formOf = (tiers) => (tiers.size > 1 ? 'mixed' : [...tiers][0]);

/**
 * @param {{ sales: any[], months: Record<string, { finalized?: boolean }>, qualificationOf: (s: any) => string, tierOf: (s: any) => string, windows?: number[] }} input
 */
export function repeatPurchase({ sales, months, qualificationOf, tierOf, windows = REPEAT_WINDOWS }) {
  const { groups, excluded } = groupByBuyer(sales, { qualificationOf, tierOf });
  const settled = (from, to) => monthsBetween(from, to).every((m) => months?.[m]?.finalized === true);
  const buyers = groups.map((g) => {
    const days = [...g.days.keys()].sort();
    return { qualification: g.qualification, days, sameDay: g.days.get(days[0]).size > 1, firstForm: formOf(g.days.get(days[0])), nextForm: days[1] ? formOf(g.days.get(days[1])) : null };
  });
  const summarize = (list) => windows.map((n) => {
    const eligible = list.filter((b) => settled(b.days[0], addDays(b.days[0], n)));
    const repeated = eligible.filter((b) => b.days[1] && b.days[1] <= addDays(b.days[0], n));
    return { days: n, eligible: eligible.length, repeated: repeated.length, waiting: list.length - eligible.length };
  });
  const longest = Math.max(...windows);
  const transitions = new Map();
  for (const b of buyers) {
    if (!settled(b.days[0], addDays(b.days[0], longest)) || !b.days[1] || b.days[1] > addDays(b.days[0], longest)) continue;
    const key = `${b.firstForm}>${b.nextForm}`;
    transitions.set(key, (transitions.get(key) ?? 0) + 1);
  }
  const ids = [...new Set(buyers.map((b) => b.qualification))];
  return {
    ledgerFrom: sales.reduce((a, s) => (!a || s.date < a ? s.date : a), null),
    buyers: buyers.length,
    excluded,
    all: summarize(buyers),
    byQualification: ids
      .map((id) => { const list = buyers.filter((b) => b.qualification === id); return { id, buyers: list.length, windows: summarize(list) }; })
      .sort((a, b) => b.buyers - a.buyers),
    transitions: [...transitions].map(([key, count]) => { const [from, to] = key.split('>'); return { from, to, count }; }).sort((a, b) => b.count - a.count),
    transitionWindow: longest,
  };
}

/**
 * 少人数の行をまとめる。人数が minGroup 未満の資格・形式の移り方は「その他」に合算し、
 * 合算しても minGroup 未満なら人数を null（伏せる）にする。
 */
export function suppressSmall(result, minGroup = MIN_GROUP) {
  const fold = (rows, countOf, merge) => {
    const big = rows.filter((r) => countOf(r) >= minGroup);
    const small = rows.filter((r) => countOf(r) < minGroup);
    return small.length ? [...big, merge(small)] : big;
  };
  const hide = (n) => (n > 0 && n < minGroup ? null : n);
  const windows = (ws) => ws.map((w) => ({ ...w, eligible: hide(w.eligible), repeated: hide(w.repeated), waiting: hide(w.waiting) }));
  const sum = (rows, i, k) => rows.reduce((a, r) => a + r.windows[i][k], 0);
  return {
    ...result,
    all: windows(result.all),
    byQualification: fold(result.byQualification, (r) => r.buyers, (small) => ({
      id: 'other',
      buyers: small.reduce((a, r) => a + r.buyers, 0),
      windows: small[0].windows.map((w, i) => ({ days: w.days, eligible: sum(small, i, 'eligible'), repeated: sum(small, i, 'repeated'), waiting: sum(small, i, 'waiting') })),
    })).map((r) => ({ ...r, buyers: hide(r.buyers), windows: windows(r.windows) })),
    transitions: fold(result.transitions, (t) => t.count, (small) => ({ from: 'other', to: 'other', count: small.reduce((a, t) => a + t.count, 0) })).map((t) => ({ ...t, count: hide(t.count) })),
  };
}
