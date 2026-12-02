/**
 * note-catalog.mjs — note のマガジン台帳を読む唯一の入口（DN-1370）。
 *
 * 正本は config/products.json（channel: note の catalog）。src/lib/note-magazines.ts はそこから
 * `npm run product -- gen` で作る生成物なので、検査は TS を正規表現で読まずにここを使う。
 * 以前は check-magazine-membership・verify-note-magazines・audit-note-funnel が TS を別々の区切りで読み、
 * build-note-published-index は CLI の check-magazine-membership から parseSoT を import していた。
 */
import { readDataset } from './dataset-io.mjs';

/**
 * マガジンの一覧（note-magazines.ts と同じ並び・同じ項目）。
 * @param {string} root リポジトリの絶対パス
 * @returns {Array<{ id: string, published: boolean, noteUrl: string, title: string, price?: string, description?: string, noteTitle?: string, retiredAt?: string, shelvedAt?: string }>}
 */
export function noteMagazines(root) {
  return readDataset(root, 'config.products').products
    .filter((p) => p.channel === 'note' && p.catalog)
    .map((p) => ({ ...p.catalog, id: p.catalog.id ?? p.id }));
}

/** マガジンの URL から m… の key を取る */
export const magazineKeyOf = (noteUrl) => /note\.com\/[^/]+\/m\/(m[0-9a-f]+)/.exec(noteUrl ?? '')?.[1] ?? null;

/**
 * price の「（N本セット」「（N記事セット」を収録数の宣言として読む。
 * description の散文は小計を含むので総数として読まない（道路の「…4テーマ＝計9記事）…（全24記事）」）。
 */
export function declaredCount(price) {
  const pm = /（(\d+)(?:本|記事)セット/.exec(price ?? '');
  return pm ? { kind: pm[0].includes('記事セット') ? 'N記事セット' : 'N本セット', n: Number(pm[1]) } : null;
}

/**
 * id → 収録数の照合に使う要約（check-magazine-membership・build-note-published-index）。
 * mentions は price 以外の文言（title・description・shortDescription など）の「全N記事」「計 N 記事」（参考情報・ゲートにしない）。
 */
export function indexMagazines(entries) {
  const out = {};
  for (const m of entries) {
    out[m.id] = {
      id: m.id,
      key: magazineKeyOf(m.noteUrl),
      declared: declaredCount(m.price),
      mentions: [...Object.entries(m).filter(([k, v]) => k !== 'price' && typeof v === 'string').map(([, v]) => v).join('\n').matchAll(/[全計]\s?(\d+)\s?記事/g)].map((x) => Number(x[1])),
      price: m.price ?? '',
      published: m.published === true,
      title: m.title ?? '',
    };
  }
  return out;
}
