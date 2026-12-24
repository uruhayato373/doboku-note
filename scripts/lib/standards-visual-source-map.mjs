/**
 * 基準書の画面判定で、画面の表・図を原本のページに結ぶ判定（standards-visual-review.mjs から呼ぶ）。
 * 表を見出し＋3 列以下に組み直した章は、元の表 1 つが画面で複数の表になり、順番では数が合わない。
 * 組み直した表は `<section data-standard-table="standard-table-<key>-<n>">` の key で元の表（Markdown の
 * 「table-override: <key>」の印）に結ぶ（同じ section の中の「測定箇所」の図も同じ・DN-1521）。それ以外は従来どおり出てくる順で結ぶ。
 */

const TABLE_OVERRIDE_KEY = /^\{\/\*\s*table-override:\s*([a-f0-9]{16})\s*\*\/\}$/u;
const STANDARD_TABLE_ID = /^standard-table-([a-f0-9]{16})-\d+$/u;

/** Markdown の 1 行が table-override の印なら key を返す */
export function parseTableOverrideKey(line) {
  return line.trim().match(TABLE_OVERRIDE_KEY)?.[1] ?? null;
}

/** 画面の data-standard-table の値から元の表の key を取り出す */
export function standardTableKeyFromId(id) {
  return typeof id === 'string' ? (id.match(STANDARD_TABLE_ID)?.[1] ?? null) : null;
}

/**
 * @param {{ kind: string, pages: number[] | null, key?: string }[]} mdElements Markdown の並び
 * @param {{ kind: string, tableKey?: string | null }[]} domElements 画面の並び（これまでに撮った分すべて）
 * @returns {(number[] | null)[]} domElements と同じ順の原本ページ（結べないものは null）
 */
export function assignSourcePages(mdElements, domElements) {
  const byKey = new Map();
  for (const e of mdElements) if (e.key && !byKey.has(e.key)) byKey.set(e.key, e);
  const keyed = domElements.map((d) => (d.tableKey ? byKey.get(d.tableKey) ?? null : null));
  const used = new Set(keyed.filter(Boolean));
  // key で結べなかったものは従来どおり順番（数が足りない・種類が違うものは結ばない）
  const mdRest = mdElements.filter((e) => !used.has(e));
  const domRestIdx = domElements.map((_, i) => i).filter((i) => !keyed[i]);
  const sameShape = mdRest.length >= domRestIdx.length;
  const pages = keyed.map((e) => (e ? e.pages : null));
  for (const [j, i] of domRestIdx.entries()) {
    pages[i] = sameShape && mdRest[j]?.kind === domElements[i].kind ? mdRest[j].pages : null;
  }
  return pages;
}
