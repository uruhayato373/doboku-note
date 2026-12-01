/**
 * coconala-catalog.mjs — ココナラのカタログ SoT（coconala-services.ts）と出品投入 SoT（coconala-listings.json）を読む
 * ---------------------------------------------------------------------------
 * ブラウザを開かない読み取り専用の関数だけを置く（Playwright を import しない）。
 * 出品・編集スクリプトは coconala-session.mjs 経由で、CI のオフライン／公開ページ検査は直接これを使う。
 * TS を node で直接 import できないため、正規表現でエントリを切り出す（check-coconala-wiring.mjs と同じ方式）。
 * ---------------------------------------------------------------------------
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { datasetPath } from './datasets.mjs';
import { readDataset } from './dataset-io.mjs';
import { REPO_ROOT as ROOT } from './repository-paths.mjs';

export const CATALOG_PATH = join(ROOT, 'src/lib/coconala-services.ts');
export const LISTINGS_PATH = join(ROOT, datasetPath('config.coconala-listings'));

/**
 * カタログ TS の本文からサービスを抽出する（純粋関数）。
 * @returns {Record<string, {id,status,serviceUrl,priceYen,title,shortTitle,listedAt,examScope,pauseReason}>}
 */
export function parseCatalog(ts) {
  const rawStart = ts.indexOf('const SERVICES_RAW');
  const body = rawStart >= 0 ? ts.slice(rawStart) : ts;
  // 各エントリは `id:` から次の `id:` まで。status/serviceUrl はその範囲で探す（フィールド順に依存しない）。
  // 2026-09-30、status と serviceUrl の間に pauseReason を入れた2件が黙ってカタログから消えた。
  const re = /^\s{4}id:\s*'([^']+)',/gm;
  const hits = [];
  let m;
  while ((m = re.exec(body))) hits.push({ id: m[1], at: m.index });
  hits.forEach((cur, i) => {
    const slice = body.slice(cur.at, hits[i + 1] ? hits[i + 1].at : body.length);
    cur.status = (slice.match(/status:\s*'([^']+)'/) || [])[1];
    cur.serviceUrl = (slice.match(/serviceUrl:\s*'([^']*)'/) || [])[1] ?? '';
  });
  const out = {};
  hits.forEach((cur, i) => {
    const slice = body.slice(cur.at, hits[i + 1] ? hits[i + 1].at : body.length);
    const pm = slice.match(/priceYen:\s*(\d+)/);
    const tm = slice.match(/title:\s*'([^']*)'|title:\s*"([^"]*)"/);
    const sm = slice.match(/shortTitle:\s*'([^']*)'/);
    const lm = slice.match(/listedAt:\s*'([^']*)'/);
    // examScope: ['civil-1'] → ['civil-1']（サムネの級別テーマ選択が使う）
    const em = slice.match(/examScope:\s*\[([^\]]*)\]/);
    // paused の理由。'retired'（恒久廃止）と 'absence'（長期不在の一時休止）を区別する。
    // これが無いと一括復帰で恒久廃止した商品まで復活する（coconala-pause --resume --absence が使う）。
    const rm = slice.match(/pauseReason:\s*'([^']*)'/);
    // 一度に受注可能な件数（定員）。読まないと coconala-edit の orderLimit が渡らず、画面の件数が黙って古いまま残る（2026-11-19）
    const wm = slice.match(/weeklyCapacity:\s*(\d+)/);
    out[cur.id] = {
      id: cur.id,
      status: cur.status,
      serviceUrl: cur.serviceUrl,
      priceYen: pm ? parseInt(pm[1], 10) : null,
      title: tm ? (tm[1] || tm[2]) : '',
      shortTitle: sm ? sm[1] : null,
      listedAt: lm ? lm[1] : null,
      examScope: em ? [...em[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [],
      pauseReason: rm ? rm[1] : null,
      weeklyCapacity: wm ? parseInt(wm[1], 10) : undefined,
    };
  });
  return out;
}

/** カタログ SoT を読む */
export function readCatalog() {
  return parseCatalog(readFileSync(CATALOG_PATH, 'utf-8'));
}

/** listings SoT（coconala-listings.json）を読む */
export function readListings() {
  try {
    return JSON.parse(readFileSync(LISTINGS_PATH, 'utf8')).listings || {};
  } catch {
    return {};
  }
}

/**
 * 商品の正本（config/products.json）の channel=coconala から、parseCatalog と同じ形のカタログを作る（純粋）。
 * 生成物 coconala-services.ts には無い qualification・priceHistory・resumeOn・archivedAt も載せる。並びは order の順。
 * @param {Array<{ id: string, channel: string, qualification?: string, order?: number, catalog: Record<string, any> }>} products
 */
export function catalogFromProducts(products) {
  const out = {};
  const rows = (products ?? []).filter((p) => p.channel === 'coconala').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const p of rows) {
    const c = p.catalog ?? {};
    out[p.id] = {
      id: p.id,
      status: c.status,
      serviceUrl: c.serviceUrl ?? '',
      priceYen: Number.isFinite(c.priceYen) ? c.priceYen : null,
      title: c.title ?? '',
      shortTitle: c.shortTitle ?? null,
      listedAt: c.listedAt ?? null,
      examScope: c.examScope ?? [],
      pauseReason: c.pauseReason ?? null,
      weeklyCapacity: c.weeklyCapacity,
      qualification: p.qualification ?? null,
      priceHistory: Array.isArray(c.priceHistory) ? c.priceHistory : [],
      resumeOn: c.resumeOn ?? null,
      archivedAt: c.archivedAt ?? null,
    };
  }
  return out;
}

/** 商品の正本からカタログを読む（管理画面の読み元）。正本が無い・壊れていれば throw */
export function readCatalogFromProducts(root = ROOT) {
  return catalogFromProducts(readDataset(root, 'config.products').products);
}
