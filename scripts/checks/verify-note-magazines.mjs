#!/usr/bin/env node
/**
 * verify-note-magazines.mjs
 * ---------------------------------------------------------------------------
 * note.com の公開マガジン一覧・各マガジンの収録記事を public API から取得し、
 * src/lib/note-magazines.ts（SoT）と突合してズレ（未配線・非公開化・価格ドリフト）
 * を検出する再利用ツール。
 *
 * 背景: ドキュメントと note 現実が乖離していた（例: 完全パックは「6本」と記載
 *       されていたが実際は 53 記事収録）。SoT と現実の定期照合を機械化する。
 *
 * 取得経路（会社 PC プロキシ対策）:
 *   - HTTP(S)_PROXY 環境変数を curl が自動利用（202.221.175.116:3128 等）
 *   - curl に --ssl-no-revoke を付与（schannel の失効確認エラー回避が必須）
 *   - note 公開 API（認証不要）:
 *       creators/{name}/contents?kind=magazine&page=N  … マガジン一覧
 *       /api/v1/magazines/{key}/notes?page=N            … マガジン収録記事
 *       記事 1 本の状態（lib/note-api.mjs の fetchNote）       … 単品の価格・公開状態（DN-0704）
 *   - Playwright（@playwright/test 1.59.1 導入済）は API が壊れた場合の
 *     フォールバック。Nuxt SPA のため通常は API の方が堅牢。
 *
 * 使い方:
 *   npm run verify-note-magazines              # 一覧取得＋SoT突合（note↔note-magazines.ts）＋単品の価格照合（note↔products.json）
 *   npm run verify-note-magazines -- --vs-txt  # note掲載文.txt(SoT)↔note も突合（タイトル/価格/説明/文字数）
 *   npm run verify-note-magazines -- --contents   # 各マガジンの収録記事も取得
 *   npm run verify-note-magazines -- --json       # スナップショットを JSON 保存
 * ---------------------------------------------------------------------------
 *
 * npm run verify-note-magazines — note の公開状態を正本と照合する（読み取りだけ・公開 API）。マガジン一覧（題名・価格・配線）を `note-magazines.ts` と、単品（`config/products.json` の channel=note・tier=single）の価格・公開状態を記事単位で正本と照合する（DN-0704）。`-- --contents` で収録記事、`-- --vs-txt` で `note掲載文.txt`、`-- --json` で `data/note/magazines.json`（`--contents --json` をセットで）。exit 0＝ズレなし／1＝検査不成立（一覧が取れない・収録記事か単品の取得失敗が支配的）／2＝ズレあり。土曜の Mac の収集の note-audit 段（weekly-collect・公開 API）が週次で `--vs-txt --contents --json` を回す（DN-0847）。詳細は [note-api-verification.md](note-api-verification.md)
 */

import { readFileSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseNoteText, checkLimits } from '../lib/note-meta.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { NOTE_CREATOR as CREATOR } from '../lib/site-identity.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { curlJson as apiCurlJson, fetchNote } from '../lib/note-api.mjs';
import { loadProducts, blockingErrors, PRODUCTS_REL } from '../lib/product-registry.mjs';
import { priceNum, singleTargets, fetchable, reconcileSinglePrices } from '../lib/note-single-price.mjs';

const SOT_PATH = join(ROOT, 'src/lib/note-magazines.ts');
const SNAPSHOT_PATH = join(ROOT, datasetPath('note.magazines'));

const args = process.argv.slice(2);
const WANT_CONTENTS = args.includes('--contents');
const WANT_JSON = args.includes('--json');
const WANT_VS_TXT = args.includes('--vs-txt');

/** curl で JSON を取得（プロキシ + 失効チェック無効化）。HTML が返ったら null。 */
// 同期の待ち（lib/note-api.mjs の curlJson は spawnSync で curl を回す同期実装なので await を使わない）

// note API の取得は lib/note-api.mjs の curlJson に集約（DN-0694）。ここは「JSON か null」の従来の形（連続取得で弾かれたときの再試行 2 回）
const curlJson = (url) => apiCurlJson(url, { retries: 2, delayMs: 2000 }).json;

/** creator の全マガジンを取得（ページ送り）。 */
function fetchAllMagazines() {
  const out = [];
  // 1 ページ 6 誌。上限を 20 ページにしていたため 121 誌目以降を読まず、2026-11-30 に 132 誌のうち 12 誌が収録記録から抜けた。
  // 総数（totalCount）まで読み、足りなければ止める（検査ゼロを PASS と呼ばない）。
  let total = null;
  for (let page = 1; page <= 200; page++) {
    const d = curlJson(
      `https://note.com/api/v2/creators/${CREATOR}/contents?kind=magazine&page=${page}`
    );
    const data = d?.data;
    const contents = data?.contents ?? [];
    if (Number.isInteger(data?.totalCount)) total = data.totalCount;
    if (contents.length === 0) break;
    for (const m of contents) {
      out.push({
        key: m.key,
        id: m.id,
        name: m.name,
        price: m.price ?? null,
        description: m.description ?? '',
        publishAt: m.publishAt ?? null,
      });
    }
    if (data?.isLastPage) break;
  }
  if (total !== null && out.length !== total) throw new Error(`マガジン一覧が欠落: ${out.length}/${total}`);
  return out;
}

/**
 * マガジンの収録記事を取得（ページ送り）。取得に失敗したら null（0 件の [] とは区別する）。
 * 以前は失敗も `?? []` で 0 件として snapshot に書き、check-magazine-membership が「ライブ 0」と
 * 誤判定していた（2026-10-01 に 39 誌・DN-0482）。null の誌は snapshot に notes を書かず、軸 C は未検査になる。
 */
function fetchMagazineNotes(key) {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const d = curlJson(`https://note.com/api/v1/magazines/${key}/notes?page=${page}`);
    if (!Array.isArray(d?.data?.notes)) return null;
    const notes = d.data.notes;
    if (notes.length === 0) break;
    for (const n of notes) {
      out.push({ key: n.key, name: n.name, price: n.price ?? 0 });
    }
    if (d?.data?.isLastPage) break;
  }
  return out;
}

/** note-magazines.ts（SoT）から id / published / noteUrl / noteTitle / price / retiredAt を抽出。 */
function parseSoT() {
  const ts = readFileSync(SOT_PATH, 'utf-8');
  const entries = [];
  // id / published / noteUrl はこの順で固定（ファイル規約）
  const re = /id:\s*'([^']+)',\s*published:\s*(true|false),\s*noteUrl:\s*'([^']*)'/g;
  let m;
  const indices = [];
  while ((m = re.exec(ts)) !== null) {
    indices.push({ id: m[1], published: m[2] === 'true', noteUrl: m[3], at: m.index });
  }
  for (let i = 0; i < indices.length; i++) {
    const cur = indices[i];
    const next = indices[i + 1];
    const slice = ts.slice(cur.at, next ? next.at : ts.length);
    const pm = slice.match(/price:\s*'([^']*)'/);
    const tm = slice.match(/noteTitle:\s*'((?:[^'\\]|\\.)*)'/);
    const keyMatch = cur.noteUrl.match(/\/m\/(m[0-9a-f]+)/);
    entries.push({
      id: cur.id,
      published: cur.published,
      noteUrl: cur.noteUrl,
      key: keyMatch ? keyMatch[1] : null,
      priceStr: pm ? pm[1] : null,
      noteTitle: tm ? tm[1].replace(/\\(.)/g, '$1') : null,
      retired: /retiredAt:\s*'/.test(slice),
    });
  }
  return entries;
}

/** note掲載文.txt（SoT）↔ note 公開状態 突合（--vs-txt）。 */
const normT = (s) => (s || '').normalize('NFKC').replace(/\s+/g, '');
function commonPrefix(a, b) { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; }
function findTxtFiles() {
  let entries = [];
  try { entries = readdirSync(join(ROOT, 'content/note'), { recursive: true, encoding: 'utf-8' }); } catch { return []; }
  return entries.filter((f) => f.endsWith('note掲載文.txt')).map((f) => join(ROOT, 'content/note', f));
}
function reconcileTxt(mags) {
  const out = [];
  let checked = 0, unpublished = 0;
  for (const p of findTxtFiles()) {
    let m;
    try { m = parseNoteText(readFileSync(p, 'utf-8')); } catch { continue; }
    // 説明文の先頭一致で最良マッチ（タイトルがドリフトしても同定できる）
    let best = null, bs = 0;
    for (const n of mags) { const s = commonPrefix(normT(m.description), normT(n.description)); if (s > bs) { bs = s; best = n; } }
    if (bs < 25 || !best) { unpublished++; continue; } // note に該当公開マガジン無し
    checked++;
    const label = p.split(/[/\\]/).slice(-2, -1)[0];
    const a = normT(m.description), b = normT(best.description);
    if (normT(m.title) !== normT(best.name)) out.push(`[タイトル差] ${label}: txt「${m.title}」≠ note「${best.name}」`);
    if (String(m.setPrice) !== String(best.price)) out.push(`[価格差] ${label}: txt¥${m.setPrice} ≠ note¥${best.price}`);
    if (!(a === b || a.startsWith(b.slice(0, 100)) || b.startsWith(a.slice(0, 100)))) out.push(`[説明差] ${label}`);
    const lint = checkLimits(m);
    if (lint.length) out.push(`[文字数超過] ${label}: ${lint.join(' / ')}`);
  }
  return { checked, unpublished, txtIssues: out };
}

/**
 * 単品（products.json の channel=note・tier=single）の価格・公開状態を記事単位の公開 API で照合する（DN-0704）。
 * マガジン一覧には単品が出ないので、記事ごとに fetchNote で読む。判定は lib/note-single-price.mjs の純関数。
 */
async function verifySingles() {
  const { products, errors } = loadProducts();
  const blocking = blockingErrors(errors);
  if (blocking.length) {
    console.error(`✗ 検査不成立: 商品の正本を読めない（${blocking[0]}${blocking.length > 1 ? ` ほか ${blocking.length - 1} 件` : ''}）`);
    return { issues: [], inconclusive: true };
  }
  const { targets, skipped } = singleTargets(products);
  const results = new Map();
  for (const t of targets.filter(fetchable)) {
    results.set(t.id, await fetchNote(t.key, { retries: 2, delayMs: 2000 }));
  }
  const r = reconcileSinglePrices(targets, results);
  console.log(`\n--- 単品の価格照合（note↔${PRODUCTS_REL}・記事単位の公開 API）---`);
  for (const m of r.matched) console.log(`  OK  ${m.id}  ${m.key}  ¥${m.price}`);
  for (const i of r.issues) console.log(`  ${i}`);
  for (const f of r.failed) console.log(`  [取得失敗] ${f.id}（${f.key}）: ${f.error}（未検査・ズレなしではない）`);
  console.log(
    `単品: 対象 ${r.total} 件（対象外 ${skipped.length} 件${skipped.length ? `: ${skipped.map((s) => `${s.id}=${s.reason}`).join(', ')}` : ''}）` +
      ` / 取得 ${r.attempted} 件 / 検査 ${r.checked} 件 / 一致 ${r.matched.length} 件 / ズレ ${r.issues.length} 件 / 取得失敗 ${r.failed.length} 件`
  );
  if (r.inconclusive) {
    console.error(`✗ 検査不成立: 単品の価格照合（検査 ${r.checked} 件 / 取得失敗 ${r.failed.length}/${r.attempted} 件）`);
  }
  return { issues: r.issues, inconclusive: r.inconclusive };
}

async function main() {
  console.log('=== note 公開マガジン照合 ===');
  console.log(`creator: ${CREATOR}`);

  const mags = fetchAllMagazines();
  if (mags.length === 0) {
    console.error(
      'ERROR: マガジンを取得できませんでした。プロキシ/疎通を確認してください。\n' +
        '  手動確認: curl -sS --ssl-no-revoke "https://note.com/api/v2/creators/dobokunote/contents?kind=magazine&page=1"'
    );
    process.exit(1);
  }
  console.log(`note 公開マガジン: ${mags.length} 件\n`);

  const sot = parseSoT();
  const sotByKey = new Map(sot.filter((e) => e.key).map((e) => [e.key, e]));
  const noteByKey = new Map(mags.map((m) => [m.key, m]));

  // --- 一覧表示 ---
  console.log('--- note 公開マガジン一覧（key / ¥price / SoT配線 / 価格整合）---');
  for (const m of mags) {
    const s = sotByKey.get(m.key);
    const wired = s ? `SoT:${s.id}` : 'SoT未配線';
    let pflag = '';
    if (s) {
      const sp = priceNum(s.priceStr);
      if (sp != null && sp !== m.price) pflag = `  ⚠価格 SoT¥${sp}≠note¥${m.price}`;
    }
    console.log(`  ${m.key}  ¥${m.price}  ${wired}${pflag}  ${m.name}`);
  }

  // --- 突合（ズレ検出）---
  const issues = [];
  for (const m of mags) {
    if (!sotByKey.has(m.key)) {
      issues.push(`[未配線] note公開「${m.name}」(${m.key}) が SoT に noteUrl 配線なし → エントリ追加 or noteUrl 反映`);
    }
  }
  for (const e of sot) {
    // note から削除して販売を終えたマガジン（retiredAt）は一覧に無いのが正しい
    if (e.key && !noteByKey.has(e.key) && !e.retired) {
      issues.push(`[非公開化?] SoT ${e.id} の noteUrl(${e.key}) が note 一覧に無い（404/非公開化の疑い）`);
    }
    // noteUrl 空の真偽は noteUrl 文字列そのもので判定する。e.key は「マガジン(/m/…)キー」で、
    // 単品記事 SKU（noteUrl が /n/… の暗記ノート等）は key=null でも noteUrl は配線済み。
    // ここで !e.key を使うと単品記事を「noteUrl 空」と誤検知する（2026-07-04 是正）。
    if (e.published && !e.noteUrl) {
      issues.push(`[要修正] SoT ${e.id} は published:true だが noteUrl 空`);
    }
  }
  for (const m of mags) {
    const s = sotByKey.get(m.key);
    if (s) {
      const sp = priceNum(s.priceStr);
      if (sp != null && sp !== m.price) {
        issues.push(`[価格ドリフト] ${s.id}: SoT¥${sp} ≠ note¥${m.price}（${m.name}）`);
      }
      // 題名の正本は noteTitle（title はサイト CTA 用で note と一致させない）
      if (!s.noteTitle) issues.push(`[題名なし] ${s.id}: noteTitle が無い → note の題名「${m.name}」を noteTitle に書く`);
      else if (s.noteTitle !== m.name) issues.push(`[題名ドリフト] ${s.id}: SoT「${s.noteTitle}」≠ note「${m.name}」`);
    }
  }

  console.log('\n--- 突合結果（note↔note-magazines.ts）---');
  if (issues.length === 0) {
    console.log('  OK: ズレなし（note公開↔SoT配線↔題名↔価格すべて一致）');
  } else {
    for (const i of issues) console.log(`  ${i}`);
  }

  // --- note掲載文.txt（SoT）↔ note 突合（--vs-txt）---
  let txtIssues = [];
  if (WANT_VS_TXT) {
    const r = reconcileTxt(mags);
    txtIssues = r.txtIssues;
    console.log(`\n--- 突合結果（note掲載文.txt↔note・公開${r.checked}本/未公開${r.unpublished}本）---`);
    if (txtIssues.length === 0) console.log('  OK: txt(SoT) と note 公開状態は一致');
    else for (const i of txtIssues) console.log(`  ${i}`);
  }

  // --- 収録記事（任意）---
  const contentsByKey = {};
  const contentsFailed = [];
  if (WANT_CONTENTS) {
    console.log('\n--- 各マガジンの収録記事 ---');
    for (const m of mags) {
      const notes = fetchMagazineNotes(m.key);
      if (notes === null) {
        contentsFailed.push(m.key);
        console.log(`\n### ${m.name}  (${m.key}) ¥${m.price}  収録: 取得失敗（未検査・0 件ではない）`);
        continue;
      }
      contentsByKey[m.key] = notes;
      console.log(`\n### ${m.name}  (${m.key}) ¥${m.price}  収録${notes.length}件`);
      for (const n of notes) {
        console.log(`   ¥${n.price}  ${n.key}  ${String(n.name).slice(0, 52)}`);
      }
    }
    console.log(`\n収録記事: 対象 ${mags.length} 誌 / 取得 ${mags.length - contentsFailed.length} 誌 / 取得失敗 ${contentsFailed.length} 誌${contentsFailed.length ? `（${contentsFailed.join(', ')}）` : ''}`);
    // 検査ゼロを PASS と呼ばない: 失敗が過半なら snapshot を上書きせず検査不成立で止める
    if (contentsFailed.length * 2 > mags.length) {
      console.error(`✗ 検査不成立: 収録記事の取得失敗が過半（${contentsFailed.length}/${mags.length}）。snapshot は書き換えない`);
      process.exit(1);
    }
  }

  // --- 単品の価格照合（DN-0704）。収録記事の取得が不成立で止まった後には回さない ---
  const singles = await verifySingles();

  // --- JSON スナップショット（任意）---
  if (WANT_JSON) {
    mkdirSync(dirname(SNAPSHOT_PATH), { recursive: true });
    const snapshot = {
      fetchedAt: new Date().toISOString(),
      creator: CREATOR,
      magazineCount: mags.length,
      magazines: mags.map((m) => ({
        ...m,
        sotId: sotByKey.get(m.key)?.id ?? null,
        notes: contentsByKey[m.key] ?? undefined,
      })),
      ...(WANT_CONTENTS ? { contentsFailed } : {}),
      issues,
    };
    const outPath = SNAPSHOT_PATH;
    writeFileSync(outPath, JSON.stringify(snapshot, null, 2), 'utf-8');
    console.log(`\nスナップショット保存: ${outPath}`);
  }

  const total = issues.length + txtIssues.length + singles.issues.length;
  console.log(`\n完了: マガジン ${mags.length} 件 / SoTズレ ${issues.length} 件${WANT_VS_TXT ? ` / txtズレ ${txtIssues.length} 件` : ''} / 単品ズレ ${singles.issues.length} 件${singles.inconclusive ? '（単品は検査不成立）' : ''}`);
  // 単品の照合が成立していなければ、ズレの有無より先に検査不成立（exit 1）を返す
  process.exitCode = singles.inconclusive ? 1 : total === 0 ? 0 : 2;
}

await main();
