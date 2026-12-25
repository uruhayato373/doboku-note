/**
 * note-bank-articles.mjs — 施工経験記述の「想定工事バンク」と、総監の立場別論文の単品記事の題名から、売上台帳の productId を引く索引。
 * ---------------------------------------------------------------------------
 * なぜ要るか（2026-10-24・DN-0817 の調査）: 単品記事の productId は、前に売れたときの記録（同じ題名）か手当表でしか
 * 解決できず、初めて売れた記事は `article:unknown-*` になっていた。unknown の売上は資格に分類できないので、
 * 書き戻しの commit が check-qualification-market で止まり、その回の取得（他の売上・アクセス）もまるごと捨てられた
 * （2026-10-22: 2級 工事65 小口径推進工法の ¥1,680 1 件で、login-collectors の note の書き戻し全体が落ちた）。
 * バンクの記事は 2 冊で 180 本を超え、初めて売れるたびに同じことが起きるので、ディレクトリの規則で引く。
 *
 * 規則（既存の売上の id と同じ）: 番号はディレクトリ名の数字をそのまま使う（工事08 → 08、工事105 → 105）。
 *   2級土木-想定工事バンク/工事NN-*      → article:civil-2-koji-bank-NN
 *   1級土木-経験記述-完全攻略パック/工事NN-* → article:civil-1-keiken-pack-NN
 *   総監の立場別マガジン essay-<立場>-magazine の収録記事（config/products.json の members）
 *     R0N/ → article:essay-<立場>-r0N、R08-yosou-N/ → article:essay-<立場>-r08-N
 *     （2026-12-25・収益拡大51: 題名がマガジンの短い名前を含むため、初めて売れた単品 66 本がマガジンの売上に化けていた）
 * ---------------------------------------------------------------------------
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { frontmatterValue } from './note-attachments.mjs';
import { datasetPath } from './datasets.mjs';
import { NOTE_CONTENT_ROOT } from './repository-paths.mjs';

export const BANKS = [
  { dir: join('1級・2級土木', '2級土木', 'magazines', '2級土木-想定工事バンク'), prefix: 'article:civil-2-koji-bank-' },
  { dir: join('1級・2級土木', '1級土木', 'magazines', '1級土木-経験記述-完全攻略パック'), prefix: 'article:civil-1-keiken-pack-' },
];

/** 題名の照合用の正規化（全角半角・空白のゆれを吸収） */
export const normalizeTitle = (title) => String(title || '').normalize('NFKC').replace(/\s+/g, ' ').trim();

/** ディレクトリ名（工事NN-…）から productId（pure）。規則に当たらなければ null */
export function bankProductId(dirName, prefix) {
  const m = /^工事(\d+)-/.exec(dirName);
  return m ? `${prefix}${m[1]}` : null;
}

/** 立場別マガジンの id と収録原稿の path から、単品の productId（pure）。規則に当たらなければ null */
export function personaEssayProductId(magazineId, memberPath) {
  const persona = /^essay-(.+)-magazine$/.exec(magazineId)?.[1];
  const dir = /\/総監模範論文-[^/]+\/R(\d{2})(?:-yosou-(\d+))?\/article\.md$/.exec(memberPath);
  return persona && dir ? `article:essay-${persona}-r${dir[1]}${dir[2] ? `-${dir[2]}` : ''}` : null;
}

/** 索引に入れる原稿（path と productId）を並べる */
function* bankArticles(noteRoot) {
  for (const bank of BANKS) {
    const root = join(noteRoot, bank.dir);
    if (!existsSync(root)) continue;
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory()) yield { file: join(root, entry.name, 'article.md'), id: bankProductId(entry.name, bank.prefix) };
    }
  }
  const { products } = JSON.parse(readFileSync(datasetPath('config.products'), 'utf8'));
  for (const product of products) {
    for (const member of product.members ?? []) {
      yield { file: join(noteRoot, member.replace(/^content\/note\//, '')), id: personaEssayProductId(product.id, member) };
    }
  }
}

/**
 * 題名（正規化）→ productId の索引。題名が重なる記事は曖昧なので索引に入れない（推定しない）。
 * @param {string} [noteRoot]
 * @returns {Map<string, string>}
 */
export function bankArticleIndex(noteRoot = NOTE_CONTENT_ROOT) {
  const index = new Map();
  const dup = new Set();
  for (const { file, id } of bankArticles(noteRoot)) {
    if (!id || !existsSync(file)) continue;
    const title = normalizeTitle(frontmatterValue(readFileSync(file, 'utf8'), 'title'));
    if (!title) continue;
    if (index.has(title)) dup.add(title);
    index.set(title, id);
  }
  for (const t of dup) index.delete(t);
  return index;
}
