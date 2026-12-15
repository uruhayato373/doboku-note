// note の同期順にだけ使う。販売履歴の金額とマガジンの推定配分は分けて保持し、未照合は null。
// 記事別 PV の salesYen は販売履歴と重なるため足さない。会員売上も個々の記事には帰属させない。
import { readDatasetIf } from './dataset-io.mjs';
import { addDays } from './gsc-date-range.mjs';
import { todayJst } from './jst-date.mjs';
import { canonicalizeProductId } from './sales-normalize.mjs';
import { buildProductIndex } from './product-sales.mjs';
import { titleTextHash } from './note-republish-hash.mjs';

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
  // 最後に反映した題名のハッシュ。形式が不正なら使わない。
  function recordedHashes() {
    const id = 'state.note-republish-hashes';
    try {
      const value = readDatasetIf(root, id, {})?.titleHashes;
      if (value === undefined || value === null) return {};
      if (typeof value === 'object' && !Array.isArray(value)) return value;
      console.warn('[note-sync] ' + id + ' の titleHashes が不正です。使わずに続けます');
    } catch (error) {
      console.warn('[note-sync] ' + id + ' を順位の計算から除外します', error.message);
    }
    return {};
  }
  return {
    today, sales: rows('note.sales', 'sales'), magazines: rows('note.magazines', 'magazines'),
    views: rows('note.articles-pv', 'rows', { month }),
    products: rows('config.products', 'products'), titleHashes: recordedHashes(),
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

export function syncPriorities(items, { today = todayJst(), sales = [], magazines = [], views = [], products = [], titleHashes = {} } = {}) {
  const start = addDays(today, -89);
  // 現在の題名と最後に反映した題名の和集合から、1 件だけに絞れる記事を探す。
  const hashIndex = new Map();
  const recorded = titleHashes && typeof titleHashes === 'object' && !Array.isArray(titleHashes) ? titleHashes : {};
  for (const item of items) {
    const hashes = new Set();
    if (typeof item.title === 'string' && item.title) hashes.add(titleTextHash(item.title));
    const last = Object.hasOwn(recorded, item.path) ? recorded[item.path] : null;
    if (typeof last === 'string' && last) hashes.add(last);
    for (const h of hashes) hashIndex.set(h, (hashIndex.get(h) ?? new Set()).add(item));
  }
  const byTitle = title => {
    if (typeof title !== 'string' || !title) return undefined;
    const found = hashIndex.get(titleTextHash(title));
    return found?.size === 1 ? [...found][0] : undefined;
  };
  const noteProducts = (Array.isArray(products) ? products : []).filter(p => p?.channel === 'note' && typeof p.id === 'string');
  const toDestination = buildProductIndex(noteProducts).toDestination;
  const byProduct = uniqueIndex(magazines, m => canonicalizeProductId(m?.sotId));
  const byId = uniqueIndex(items, i => i.noteId);
  const priorities = new Map(items.map(i => [i, { directYen: null, magazineShareYen: null, pageViews: null }]));

  for (const sale of sales) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sale?.date) || sale.date < start || sale.date > today ||
        !Number.isSafeInteger(sale.price) || sale.price <= 0) continue;
    if (sale.type === 'article') {
      // 安定した商品 ID を先に使う。対応先が曖昧・範囲外なら題名では付けない。
      const productId = typeof sale.productId === 'string' ? canonicalizeProductId(sale.productId.replace(/^article:/, '')) : null;
      const mapped = productId ? toDestination?.get(productId) : undefined;
      let item;
      if (mapped === undefined) item = byTitle(sale.title);
      else if (Array.isArray(mapped) && mapped.length === 1 && /^n/.test(mapped[0])) item = byId.get(mapped[0]);
      const p = priorities.get(item);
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
  // 新旧の題名が同じ記事を指す場合も、月次 PV を上書きしない。
  const resolved = uniqueIndex(views, v => byTitle(v?.title));
  for (const [item, row] of resolved) {
    const p = priorities.get(item);
    if (p && Number.isSafeInteger(row?.pageViews) && row.pageViews >= 0) p.pageViews = row.pageViews;
  }
  for (const p of priorities.values()) {
    // 按分の端数を売上行ごとに丸めず、合算後に浮動小数の誤差を落とす。
    if (p.magazineShareYen !== null) p.magazineShareYen = Number(p.magazineShareYen.toFixed(4));
    p.score = Number(((p.directYen ?? 0) + (p.magazineShareYen ?? 0)).toFixed(4));
  }
  return priorities;
}
