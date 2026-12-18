/**
 * coconala-needs.mjs — ココナラの納品文で聞いたニーズの質問の回答を、件数と数値だけで集計する（純関数）
 * 読み手: scripts/coconala/coconala-needs-summary.mjs・tests/coconala-needs.test.mjs。
 * 入力は orders.json の orders[].needs（質問した日・答えた日・使ってみたいか・希望本数・続けやすい料金）。
 * 補足の文（note）は集計に使わず、返さない（購入者の文面を集計の出力へ出さない）。
 * 空の月を「需要なし」と読まない: asked が 0 件なら judged は false（聞いていない）。
 */
import { median } from './stats.mjs';

/**
 * @param {{needs?: {askedOn:string, answeredOn:string|null, interest?:string|null, perMonth?:number|null, acceptablePriceYen?:number|null}[]}[]} orders
 * @param {{from?:string, to?:string}} [range] askedOn の範囲（YYYY-MM-DD・両端を含む）。省略は全期間
 */
export function summarizeNeeds(orders, { from = '0000-00-00', to = '9999-99-99' } = {}) {
  const rows = (orders ?? []).flatMap((o) => o.needs ?? []).filter((n) => n.askedOn >= from && n.askedOn <= to);
  const answered = rows.filter((n) => n.answeredOn);
  const nums = (key) => answered.map((n) => n[key]).filter((v) => Number.isInteger(v));
  const interest = { yes: 0, maybe: 0, no: 0, unspecified: 0 };
  for (const n of answered) interest[n.interest ?? 'unspecified']++;
  const perMonth = nums('perMonth');
  const price = nums('acceptablePriceYen');
  return {
    asked: rows.length,
    answered: answered.length,
    unanswered: rows.length - answered.length,
    interest,
    perMonth: { n: perMonth.length, median: median(perMonth) },
    acceptablePriceYen: { n: price.length, median: median(price), min: price.length ? Math.min(...price) : null, max: price.length ? Math.max(...price) : null },
    judged: rows.length > 0,
  };
}
