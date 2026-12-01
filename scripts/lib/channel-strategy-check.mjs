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
  for (const r of actualPriceRows(products, articlePrices)) sets[r.channel].add(r.yen);
  return sets;
}

/** note の商品の型（products.json の tier）ごとの帯の名前。記事の単品価格は「単品」に入れる */
const NOTE_BAND = { single: '単品', article: '単品', magazine: 'マガジン', pack: 'パック' };

/** 今売っている・出す予定の商品の価格を 1 件 1 行で返す（actualPrices と actualPriceBands の共通の元） */
function actualPriceRows(products, articlePrices = {}) {
  const rows = [];
  for (const p of products ?? []) {
    const c = p.catalog ?? {};
    if (p.channel === 'note') {
      const m = c.published === true ? /^¥\s?(\d[\d,]*)/.exec(String(c.price ?? '')) : null;
      if (m) rows.push({ channel: 'note', band: NOTE_BAND[p.tier] ?? 'その他', yen: yenOf(m[1]) });
    } else if (p.channel === 'kindle') {
      if (KINDLE_STATUSES.has(c.status) && c.priceJpy > 0) rows.push({ channel: 'kindle', band: null, yen: c.priceJpy });
    } else if (p.channel === 'coconala') {
      if (COCONALA_STATUSES.has(c.status) && c.priceYen > 0) rows.push({ channel: 'coconala', band: null, yen: c.priceYen });
    }
  }
  const bodies = bundleBodyArticles(products, articlePrices);
  for (const [path, yen] of Object.entries(articlePrices ?? {})) if (yen > 0) rows.push({ channel: 'note', band: '単品', yen, bundleBody: bodies.has(path) });
  return rows;
}

const notePriceOf = (c) => {
  const m = /^¥\s?(\d[\d,]*)/.exec(String(c?.price ?? ''));
  return m ? yenOf(m[1]) : null;
};

/**
 * パック・マガジンの商品の本体として売っている記事（その商品の members に直接入り、商品と同じ価格で売る記事）のパス。
 * 記事 1 本でセットそのものを売る形で、単品の価格ではない（2026-12-01: まるごとパック 3 本が単品の帯を ¥11,800 まで広げた）。
 * 価格の大きさでは切らず、商品との結び付きで判定する。
 * @returns {Set<string>}
 */
export function bundleBodyArticles(products, articlePrices = {}) {
  const out = new Set();
  for (const p of products ?? []) {
    if (p.channel !== 'note' || !['pack', 'magazine'].includes(p.tier)) continue;
    const price = notePriceOf(p.catalog);
    if (price == null) continue;
    for (const path of p.members ?? []) if (articlePrices?.[path] === price) out.add(path);
  }
  return out;
}

/**
 * チャネルごとの実際の価格の帯（最小〜最大と件数）。note は単品・マガジン・パックに分け、単品からはセットの本体の記事（bundleBodyArticles）を除く。価格を 1 件も読めないチャネルは空配列。
 * @returns {Record<string, Array<{ label: string|null, min: number, max: number, count: number }>>}
 */
export function actualPriceBands(products, articlePrices = {}) {
  const out = { note: [], kindle: [], coconala: [] };
  for (const r of actualPriceRows(products, articlePrices)) {
    // セットの本体の記事は、単品の帯に入れない（商品の側の帯に同じ価格で入っている）
    if (r.bundleBody) continue;
    let band = out[r.channel].find((b) => b.label === r.band);
    if (!band) out[r.channel].push((band = { label: r.band, min: r.yen, max: r.yen, count: 0 }));
    band.min = Math.min(band.min, r.yen);
    band.max = Math.max(band.max, r.yen);
    band.count += 1;
  }
  const order = ['単品', 'マガジン', 'パック', 'その他'];
  out.note.sort((x, y) => order.indexOf(x.label) - order.indexOf(y.label));
  return out;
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
