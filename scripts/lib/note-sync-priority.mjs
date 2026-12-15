// note の同期順にだけ使う。販売履歴の金額とマガジンの推定配分は分けて保持し、未照合は null。
// 記事別 PV の salesYen は販売履歴と重なるため足さない。会員売上も個々の記事には帰属させない。
import { readDatasetIf } from './dataset-io.mjs';
import { addDays } from './gsc-date-range.mjs';
import { todayJst } from './jst-date.mjs';
import { canonicalizeProductId } from './sales-normalize.mjs';

export function readSyncSignals(root, today = todayJst()) {
  const month = addDays(today.slice(0, 7) + '-01', -1).slice(0, 7);
  // 並べ替えの補助資料が欠けても公開判定には影響させない。
  function rows(id, field, values) {
    try {
      const data = readDatasetIf(root, id, { values });
      if (Array.isArray(data?.[field])) return data[field];
      console.warn('[note-sync] ' + id + ' の記録なし。順位の計算から除外します');
    } catch (error) {
      console.warn('[note-sync] ' + id + ' を順位の計算から除外します', error.message);
    }
    return [];
  }
  return {
    today, sales: rows('note.sales', 'sales'), magazines: rows('note.magazines', 'magazines'),
    views: rows('note.articles-pv', 'rows', { month }),
  };
}

// 同名・同一 ID の候補が複数あるときに、最初の 1 件へ誤って売上を付けない。
function uniqueIndex(rows, keyOf) {
  const index = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (key) index.set(key, index.has(key) ? null : row);
  }
  return index;
}

export function syncPriorities(items, { today = todayJst(), sales = [], magazines = [], views = [] } = {}) {
  const start = addDays(today, -89);
  const byTitle = uniqueIndex(items, i => i.title);
  const byProduct = uniqueIndex(magazines, m => canonicalizeProductId(m?.sotId));
  const byId = uniqueIndex(items, i => i.noteId);
  const priorities = new Map(items.map(i => [i, { directYen: null, magazineShareYen: null, pageViews: null }]));

  for (const sale of sales) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sale?.date) || sale.date < start || sale.date > today ||
        !Number.isSafeInteger(sale.price) || sale.price <= 0) continue;
    if (sale.type === 'article') {
      const p = priorities.get(byTitle.get(sale.title));
      if (p) p.directYen = (p.directYen ?? 0) + sale.price;
    } else if (sale.type === 'magazine') {
      const magazine = byProduct.get(canonicalizeProductId(sale.productId));
      if (!Array.isArray(magazine?.notes)) continue;
      // 分母は誌面の全記事。反映済み・保留・--only の範囲外・原稿のない記事の取り分も残す。
      const keys = new Set(magazine.notes.map(n => n?.key));
      if ([...keys].some(key => !key)) continue;
      for (const key of keys) {
        const p = priorities.get(byId.get(key));
        if (p) p.magazineShareYen = (p.magazineShareYen ?? 0) + sale.price / keys.size;
      }
    }
  }
  for (const [title, row] of uniqueIndex(views, v => v?.title)) {
    const p = priorities.get(byTitle.get(title));
    if (p && Number.isSafeInteger(row?.pageViews) && row.pageViews >= 0) p.pageViews = row.pageViews;
  }
  for (const p of priorities.values()) {
    // 按分の端数を売上行ごとに丸めず、合算後に浮動小数の誤差を落とす。
    if (p.magazineShareYen !== null) p.magazineShareYen = Number(p.magazineShareYen.toFixed(4));
    p.score = (p.directYen ?? 0) + (p.magazineShareYen ?? 0);
  }
  return priorities;
}
