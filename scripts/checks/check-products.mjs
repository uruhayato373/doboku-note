#!/usr/bin/env node
/**
 * check-products.mjs — 商品の正本（config/products.json）のゲート（DN-0492・quality-audit ci:true）。
 * ---------------------------------------------------------------------------
 * 結果は PR の差分（正本・note-magazines.ts・コミット済みの収録記録 data/note/magazines.json・原稿）だけで決まる。
 * ネットワークは使わない（note の実物との照合は verify-note-magazines の担当）。
 *   1. 型・id の重複・正規化（canonicalFile）
 *   2. id の重複・includes の参照先・members の原稿の実在
 *   3. note-magazines.ts の生成ブロックと、ペルソナ別パックの導線・カバー設定・掲載文が正本と一致（npm run product -- gen --check と同じ判定）
 *   4. 収録の意図（members＋includes を展開）と、コミット済みの収録記録の突き合わせ（公開中のマガジンだけ）
 *      未公開の原稿（noteId 無し）は数えず「公開待ち」として件数だけ出す
 *   5. 全商品が config/product-lineup.json の rules[<channel>] のどれかに当たる（Kindle は書籍 id で引く）。
 *      当たらない商品はラインナップの画面と売上の帰属から外れる → 規則を足す（2026-11-30 に 20 件が外れたまま緑だった）
 * exit: 0 合格 / 1 違反あり・正本 0 件（検査不成立）
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ROOT, NOTE_MAGAZINES_TS, SNAPSHOT, NOTE_ONLY_MEMBER, productGroups, blockGroupsIn, loadProducts, expectedMembers, renderBlock, replaceBlock, BLOCK_BEGIN, noteKeyOf,
  writeCoconalaBlock, syncArticlePrices, syncMagazineTexts,
} from '../lib/product-registry.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { unclassifiedProducts } from '../lib/product-lineup.mjs';
import { syncIntroStandard, syncCovers, syncListings, personaPacks } from '../lib/product-note-derive.mjs';

import { hasProductPrice } from '../lib/site-product-copy.mjs';

const { products, errors } = loadProducts();
const violations = [...errors];
if (products.length === 0) {
  console.error(`[check-products] 正本を 1 件も読めなかった（検査不成立）${errors.length ? `: ${errors.join(' / ')}` : ''}`);
  process.exit(1);
}

const byId = new Map();
/** 原稿の noteId と結び付かない note 上の収録（note:<noteId>）。違反ではないが件数と中身を毎回出す */
const noteOnly = [];
for (const p of products) {
  if (byId.has(p.id)) violations.push(`${p.id}: id が重複`);
  byId.set(p.id, p);
  if (p.channel === 'note') {
    for (const field of ['title', 'shortTitle', 'description', 'shortDescription', 'badge', 'ctaCatch', 'ctaButton']) {
      if (hasProductPrice(p.catalog?.[field])) violations.push(`${p.id}: catalog.${field} に価格・割引率は記載しない`);
    }
  }
}
for (const p of products) {
  for (const inc of p.includes) if (!byId.has(inc)) violations.push(`${p.id}: includes の ${inc} が正本に無い`);
  for (const m of p.members) {
    if (NOTE_ONLY_MEMBER.test(m)) noteOnly.push(`${p.id}: ${m}`);
    else if (!existsSync(join(ROOT, m))) violations.push(`${p.id}: members の原稿が無い ${m}`);
  }
}

// 3. 生成ブロック
// Windows の作業ツリーは CRLF なので、改行を揃えて比べる（生成ブロックは LF で作る）
const ts = readFileSync(NOTE_MAGAZINES_TS, 'utf8').replace(/\r\n/g, '\n');
let blocks = 0;
const groups = productGroups(products);
for (const g of blockGroupsIn(ts)) if (!groups.some(([q]) => q === g)) violations.push(`note-magazines.ts に正本の無い資格の生成ブロックが残っている（${g}）`);
for (const [group, mine] of groups) {
  blocks++;
  if (!ts.includes(BLOCK_BEGIN(group))) {
    violations.push(`note-magazines.ts に生成ブロックが無い（${group}）→ npm run product -- gen`);
    continue;
  }
  if (replaceBlock(ts, group, renderBlock(group, mine)) !== ts) violations.push(`note-magazines.ts の生成ブロックが正本と違う（${group}）→ npm run product -- gen`);
}

const kindleCount = products.filter((p) => p.channel === 'kindle').length;
// 3c. ココナラの coconala-services.ts（SERVICES_RAW の生成ブロック）
const coconalaCount = products.filter((p) => p.channel === 'coconala').length;
try {
  if (coconalaCount && writeCoconalaBlock({ check: true })) violations.push('src/lib/coconala-services.ts の生成ブロックが正本と違う → npm run product -- gen');
} catch (e) {
  violations.push(`ココナラの生成ブロックを作れない（${e.message}）`);
}

// 3d. note の記事ごとの単品価格（frontmatter の price は正本の写し）と、掲載文の機械用の欄
let articleCheck = { registered: 0, mismatch: [], unregistered: [], missingFile: [] };
let magazineCheck = { matched: 0, files: 0, mismatch: [] };
try {
  articleCheck = syncArticlePrices({ check: true });
  for (const x of articleCheck.mismatch.slice(0, 10)) violations.push(`記事の frontmatter の price（${x.frontmatter ?? '無し'}）が正本（${x.want}）と違う ${x.rel} → 価格を変えるなら npm run product -- price <記事> <円>、戻すなら npm run product -- gen`);
  if (articleCheck.mismatch.length > 10) violations.push(`…ほか ${articleCheck.mismatch.length - 10} 本の price が正本と違う`);
  if (articleCheck.unregistered.length) violations.push(`正本に無い記事の price が ${articleCheck.unregistered.length} 本（${articleCheck.unregistered.slice(0, 3).map((x) => x.rel).join(', ')} …）→ npm run product -- gen で取り込む`);
  if (articleCheck.missingFile.length) violations.push(`正本の articlePrices に記事の無いパスが ${articleCheck.missingFile.length} 件（${articleCheck.missingFile.slice(0, 3).join(', ')} …）→ npm run product -- gen で外す`);
  magazineCheck = syncMagazineTexts({ check: true });
  for (const x of magazineCheck.mismatch) violations.push(`${x.rel} の機械用の欄（セット価格・単品価格）が正本（${x.id}）と違う → npm run product -- gen`);
} catch (e) {
  violations.push(`記事の価格・掲載文を照合できない（${e.message}）`);
}

// 3e. ペルソナ別パックの導線・カバー・掲載文（DN-0493）: 正本からの生成物が今のファイルと一致
const personaCount = personaPacks(products).length;
let introCheck = { magazines: 0, rules: 0 };
let listingCheck = { files: 0, mismatch: [] };
try {
  introCheck = syncIntroStandard({ check: true });
  for (const e of introCheck.errors) violations.push(`冒頭導線を作れない: ${e}`);
  if (introCheck.changed) violations.push(`${datasetPath('config.note-intro-standard')} のペルソナ別パックの magazines・rules が正本と違う → npm run product -- gen`);
  if (syncCovers({ check: true }).changed) violations.push(`${datasetPath('config.note-covers')} の additionalMagazines が正本と違う → npm run product -- gen`);
  listingCheck = syncListings({ check: true });
  for (const e of listingCheck.errors) violations.push(`掲載文を作れない: ${e}`);
  for (const x of listingCheck.mismatch) violations.push(`${x.rel} が正本（${x.id}）と違う → npm run product -- gen`);
} catch (e) {
  violations.push(`ペルソナ別パックの導線・カバー・掲載文を照合できない（${e.message}）`);
}

// 4. 収録の意図 × コミット済みの収録記録
let snap = null;
try {
  snap = JSON.parse(readFileSync(SNAPSHOT, 'utf8'));
} catch (e) {
  violations.push(`収録記録を読めない（${e.message}）`);
}
const live = new Map((snap?.magazines ?? []).map((m) => [m.key, new Set((m.notes ?? []).map((n) => n.key))]));
let compared = 0;
let pendingTotal = 0;
for (const p of products) {
  if (p.channel !== 'note') continue;
  const key = noteKeyOf(p.catalog.noteUrl);
  if (!key || !p.catalog.published || p.catalog.retiredAt || p.tier === 'membership') continue;
  const { ids, pending, missing } = expectedMembers(p, byId);
  for (const m of missing) violations.push(`${p.id}: 収録の意図に解決できないものがある ${m}`);
  pendingTotal += pending.length;
  const got = live.get(key);
  if (!got) {
    violations.push(`${p.id}: 収録記録に ${key} が無い（npm run verify-note-magazines -- --contents --json で取り直す）`);
    continue;
  }
  compared++;
  const notIn = [...ids].filter((k) => !got.has(k));
  const extra = [...got].filter((k) => !ids.has(k));
  if (notIn.length) violations.push(`${p.id}: note に未収録 ${notIn.length} 本（${notIn.slice(0, 5).join(', ')}${notIn.length > 5 ? ' …' : ''}）`);
  if (extra.length) violations.push(`${p.id}: 意図に無い収録 ${extra.length} 本（${extra.slice(0, 5).join(', ')}${extra.length > 5 ? ' …' : ''}）`);
}

// 5. ラインナップの規則の網羅
let lineupUnclassified = [];
try {
  lineupUnclassified = unclassifiedProducts(readDataset(ROOT, 'config.product-lineup'), products);
  for (const x of lineupUnclassified) violations.push(`${x.id}: ${datasetPath('config.product-lineup')} の rules.${x.channel} のどの規則にも当たらない${x.key === x.id ? '' : `（書籍 id ${x.key || '無し'} で引く）`}→ 規則を足す`);
} catch (e) {
  violations.push(`ラインナップの規則を照合できない（${e.message}）`);
}

console.log(`[check-products] 正本 ${products.length} 件（Kindle ${kindleCount} 冊・ココナラ ${coconalaCount} 件）/ 記事の単品価格 ${articleCheck.registered} 本 / 掲載文 ${magazineCheck.matched}/${magazineCheck.files} 本を照合 / 生成ブロック ${blocks} / ペルソナ別パック ${personaCount} 本（導線の規則 ${introCheck.rules}・掲載文 ${listingCheck.files}）/ 収録を照合 ${compared} 件（公開待ちの原稿 ${pendingTotal} 本は数えない）/ 原稿と結び付かない収録 ${noteOnly.length} 本 / ラインナップの規則 ${products.length} 件を照合・未分類 ${lineupUnclassified.length} 件 / 違反 ${violations.length} 件`);
if (noteOnly.length) console.log(`[check-products] 原稿の noteId と結び付かない収録（note 上で同じ題名の別 ID が入っているなど）:\n  ${noteOnly.join("\n  ")}`);
if (violations.length) {
  for (const v of violations) console.error(`  ✗ ${v}`);
  process.exit(1);
}
console.log('[check-products] ✓ 正本・生成ブロック・収録の意図・ラインナップの規則はそろっている');
