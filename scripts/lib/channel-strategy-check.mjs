/**
 * channel-strategy-check.mjs — チャネル設計（config/channel-strategy.json）に書いた価格の写しを、商品の正本の実価格と照合する唯一の実装。
 * 読み手: npm run check-channel-strategy（scripts/checks/check-channel-strategy.mjs・quality-audit ci:true）。
 * fourP.price と fourC.cost は人が読む文で、価格を変えても誰も直さないと古いまま残る（2026-11-30: 「月 ¥6,000」「パック ¥3,980〜11,800」が残った）。
 * 文の中の金額（¥N と、¥N〜M の M）が、そのチャネルで今売っている・出す予定の商品の価格のどれかであることだけを見る（文の意味は見ない）。
 */

/** 照合する欄（channels[] の中のパス） */
export const PRICE_FIELDS = [
  ['fourP', 'price'],
  ['fourC', 'cost'],
];

const KINDLE_STATUSES = new Set(['live', 'ready', 'in_review', 'draft']);
const COCONALA_STATUSES = new Set(['listed', 'draft']);

const yenOf = (s) => Number(String(s).replace(/,/g, ''));

/** 文の中の金額。「¥1,480」と、範囲「¥480〜2,980」の上端（¥ の付かない 2,980）を拾う */
export function yenTokens(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(/¥\s?(\d[\d,]*)(?:\s?[〜~]\s?¥?\s?(\d[\d,]*))?/g)) {
    out.push(yenOf(m[1]));
    if (m[2]) out.push(yenOf(m[2]));
  }
  return out;
}

/**
 * チャネルごとの実際の価格の集合（今売っている・出す予定のもの）。
 * note: 公開中の商品の catalog.price の先頭の ¥N と、記事の単品価格（0 は除く）／Kindle: live・ready・in_review・draft の priceJpy／
 * ココナラ: listed・draft の priceYen
 * @returns {Record<string, Set<number>>}
 */
export function actualPrices(products, articlePrices = {}) {
  const sets = { note: new Set(), kindle: new Set(), coconala: new Set() };
  for (const p of products ?? []) {
    const c = p.catalog ?? {};
    if (p.channel === 'note') {
      const m = c.published === true ? /^¥\s?(\d[\d,]*)/.exec(String(c.price ?? '')) : null;
      if (m) sets.note.add(yenOf(m[1]));
    } else if (p.channel === 'kindle') {
      if (KINDLE_STATUSES.has(c.status) && c.priceJpy > 0) sets.kindle.add(c.priceJpy);
    } else if (p.channel === 'coconala') {
      if (COCONALA_STATUSES.has(c.status) && c.priceYen > 0) sets.coconala.add(c.priceYen);
    }
  }
  for (const yen of Object.values(articlePrices ?? {})) if (yen > 0) sets.note.add(yen);
  return sets;
}

/**
 * @param {{ channels: any[] }} strategy config/channel-strategy.json
 * @param {{ products: any[], articlePrices?: Record<string, number> }} registry 商品の正本
 * @returns {{ channels: number, checked: number, mismatches: Array<{ channel: string, field: string, yen: number }>, noPrices: string[] }}
 *   checked＝照合した金額の数。noPrices＝文に金額があるのに実価格を 1 件も読めなかったチャネル（検査不成立）
 */
export function channelPriceMismatches(strategy, { products, articlePrices }) {
  const actual = actualPrices(products, articlePrices);
  const mismatches = [];
  const noPrices = [];
  let checked = 0;
  for (const ch of strategy.channels ?? []) {
    const set = actual[ch.id] ?? new Set();
    let tokens = 0;
    for (const [a, b] of PRICE_FIELDS) {
      for (const yen of yenTokens(ch[a]?.[b])) {
        tokens += 1;
        if (!set.has(yen)) mismatches.push({ channel: ch.id, field: `${a}.${b}`, yen });
      }
    }
    checked += tokens;
    if (tokens > 0 && set.size === 0) noPrices.push(ch.id);
  }
  return { channels: (strategy.channels ?? []).length, checked, mismatches, noPrices };
}
