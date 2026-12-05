/**
 * GSC Search Analytics の行から「見出しへのリンク（`https://…/a#見出し`）」の二重計上を除く（DN-1398）。
 * 検索結果の見出しリンクは、同じ表示を別 URL の行として数え直す（本体 634 表示に対し `#` の 7 行が各 124〜625 表示・0 クリック）。
 * `#` を落として足すと表示が数倍に膨らみ CTR が数分の一に見える。罠: 2026-12-04 の記録は page×query 7,814 行中 1,819 行が `#` 行。
 * 規則: 同じ (page, query) は表示=最大の行・クリック=合計・順位=最大表示の行。page を URL ごとの別ページ
 * （旧 /docs/ → 正規 URL など）へ寄せる足し算はこの関数の後で行う（それは足してよい）。
 * GSC の page 行を page キーで集計する処理は、足す前に必ずこれを通す（GA4 の行・query だけの行は対象外）。
 */

/** URL から fragment（#…）だけを除く。 */
export const stripFragment = (url) => String(url ?? '').split('#')[0];

/**
 * @param {Array<{keys: string[], clicks?: number, impressions?: number, ctr?: number, position?: number}>} rows
 * @param {{pageIndex?: number, queryIndex?: number, pageKey?: (url: string) => string}} [opts]
 *   pageKey: 同じページとみなすキー（既定は fragment を除くだけ。foldGsc は normPath を渡す）
 * @returns 入力と同じ形の行（keys[pageIndex] は pageKey 後の値。寄せた行の ctr は clicks/impressions で再計算）
 */
export function foldFragmentRows(rows, { pageIndex = 0, queryIndex = -1, pageKey = stripFragment } = {}) {
  const byKey = new Map();
  for (const r of rows ?? []) {
    const keys = [...(r.keys ?? [])];
    keys[pageIndex] = pageKey(keys[pageIndex]);
    const id = JSON.stringify(queryIndex >= 0 ? [keys[pageIndex], keys[queryIndex]] : [keys[pageIndex]]);
    const cur = byKey.get(id);
    if (!cur) { byKey.set(id, { ...r, keys }); continue; }
    cur.clicks = (cur.clicks ?? 0) + (r.clicks ?? 0);
    if ((r.impressions ?? 0) > (cur.impressions ?? 0)) { cur.impressions = r.impressions; cur.position = r.position; }
    cur.ctr = cur.impressions ? cur.clicks / cur.impressions : 0;
  }
  return [...byKey.values()];
}
