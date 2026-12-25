/**
 * qualification-receipts.mjs — 月の受取を、資格 × チャネルと、パック・マガジン・単品の内訳で並べる（DN-1439・純関数）。
 * ---------------------------------------------------------------------------
 * 入力は product-sales の台帳（data/business/product-sales/YYYY-MM.json）と月の受取（net-receipts の monthReceipts）。ここで売上を数え直さない。
 * 資格の判定は product-lineup.mjs。複数資格にまたがる商品は multiple、どの規則にも当たらない商品は unclassified の行に残す。
 * note の手取りは、その月の手数料控除後の実額を販売額の比で割り振る（確定前の月は推計の実額を割り振る）。
 * 取れていないチャネルは null（未計測）で、0 と書かない。計測済みで行が無い資格は 0。
 * 読み手: npm run qualification-receipts（月次レビュー）。
 * ---------------------------------------------------------------------------
 */
import { classifyProduct, classifySale, joinSaleProduct } from './product-lineup.mjs';
import { qualificationKey } from './sales-by-qualification.mjs';

export const RECEIPT_CHANNELS = ['note', 'kdp', 'coconala'];
const LEDGER_CHANNEL = { note: 'note', amazon: 'kdp', coconala: 'coconala' };

function rowQualification(lineup, row) {
  if (row.destination === 'note') return qualificationKey(classifySale(lineup, row.productId));
  if (row.destination === 'amazon') return qualificationKey(classifyProduct(lineup.rules?.kindle, row.bookId));
  return qualificationKey(classifyProduct(lineup.rules?.coconala, row.productId));
}

/** note の販売の型。商品の正本に結びつけばその tier（売上台帳の id は bk-* など正本と系統が違うので joinSaleProduct で引く）、結びつかない単品記事・会員は台帳の type */
export function noteTier(row, lineup, tierOf) {
  const tier = tierOf.get(joinSaleProduct(lineup, row.productId)?.id ?? row.productId) ?? row.type;
  return tier === 'article' ? 'single' : tier;
}

/** 合計を重みの比で整数に割り振る。端数は最大の行に寄せ、和を total に一致させる */
export function allocate(total, weights) {
  const sum = weights.reduce((a, w) => a + w, 0);
  if (sum === 0) return weights.map(() => 0);
  const out = weights.map((w) => Math.round((total * w) / sum));
  out[weights.indexOf(Math.max(...weights))] += total - out.reduce((a, v) => a + v, 0);
  return out;
}

/**
 * @param {{ ledger: any, receipts: any, lineup: any, products: any[] }} input
 *   ledger は product-sales の 1 か月分、receipts は loadMonthReceipts の戻り値
 */
export function qualificationReceipts({ ledger, receipts, lineup, products }) {
  const channelOf = Object.fromEntries(receipts.channels.map((c) => [c.id, c]));
  const tierOf = new Map(products.map((p) => [p.id, p.tier]));
  const rows = new Map();
  const rowOf = (id) => {
    if (!rows.has(id)) rows.set(id, { id, noteGross: 0, noteSales: 0, tiers: {}, net: Object.fromEntries(RECEIPT_CHANNELS.map((c) => [c, channelOf[c]?.value == null ? null : 0])) });
    return rows.get(id);
  };
  const unattributed = [];
  for (const r of ledger.rows) {
    const channel = LEDGER_CHANNEL[r.destination];
    if (!channel) continue;
    const id = rowQualification(lineup, r);
    if (id === 'unclassified') unattributed.push({ channel, productId: r.productId ?? r.bookId, amountYen: r.amountYen });
    const row = rowOf(id);
    if (channel === 'note') {
      row.noteGross += r.amountYen;
      row.noteSales += r.count;
      const t = (row.tiers[noteTier(r, lineup, tierOf)] ??= { count: 0, grossYen: 0 });
      t.count += r.count;
      t.grossYen += r.amountYen;
    } else if (row.net[channel] != null) row.net[channel] += r.amountYen;
  }
  const list = [...rows.values()];
  if (channelOf.note?.value != null) allocate(channelOf.note.value, list.map((r) => r.noteGross)).forEach((v, i) => { list[i].net.note = v; });
  for (const r of list) r.total = RECEIPT_CHANNELS.reduce((a, c) => a + (r.net[c] ?? 0), 0);
  list.sort((a, b) => b.total - a.total);

  // 照合: 資格別の和と、管理画面のトップと同じ月の受取額。ずれは黙って吸収せず差額で出す
  const checks = RECEIPT_CHANNELS.map((c) => {
    const sum = list.reduce((a, r) => a + (r.net[c] ?? 0), 0);
    const value = channelOf[c]?.value ?? null;
    return { channel: c, status: channelOf[c]?.status ?? 'missing', receipts: value, attributed: value == null ? null : sum, diff: value == null ? null : sum - value };
  });
  const affiliates = ledger.rows.filter((r) => r.destination === 'a8' || r.destination === 'moshimo');
  return {
    month: ledger.month,
    rows: list,
    unattributed,
    checks,
    affiliateApprovedYen: affiliates.reduce((a, r) => a + r.amountYen, 0),
    affiliatePartial: ['a8', 'moshimo'].filter((d) => ledger.coverage?.[d]?.status !== 'measured'),
  };
}

/** 月の中で受けた受注のうち、まだ納品していないものと、返信期限（無連絡なら自動キャンセルになる時刻）より後に納品したもの */
export function coconalaDelivery(orders, month) {
  const own = orders.filter((o) => String(o.date).startsWith(month) && o.status !== 'cancelled');
  return {
    orders: own.length,
    undelivered: own.filter((o) => !o.deliveredAt).length,
    late: own.filter((o) => o.deliveredAt && o.replyDueAt && new Date(o.deliveredAt) > new Date(o.replyDueAt)).length,
  };
}
