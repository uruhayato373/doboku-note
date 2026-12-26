// note 再公開ドリフト検出の共有ロジック（副作用なし・CLI から分離）。
// check-note-republish.mjs（surfacer）と note-publish.mjs / note-update-body.mjs（公開時記録）が共用。
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { todayJst } from './jst-date.mjs';
import { parseJson } from './json-io.mjs';
import { loadSiteRoutes, rewriteLegacySiteLinks } from './site-links.mjs';
import { expectedPdfName, siblingPdfNames } from './note-delivery-copy.mjs';
import { figureSvgFor, NOTE_FIGURE_RENDER_VERSION } from './note-figure-png.mjs';
import { resolveAuthorBannerOrigin } from './note-images.mjs';

export const STATE = '.claude/state/note-republish-hashes.json';

const hash16 = (s) => createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 16);

// 公開実体に対応する本文。frontmatter を除き、改行・行末空白・連続空行を正規化する。
// CTA マーカーは含めたまま（本文/CTA いずれの変更も要再公開として捕捉する）。
export function normalizeBody(raw) {
  let s = raw.replace(/^﻿/, '');
  s = s.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  s = s.replace(/\r\n/g, '\n');
  s = s.split('\n').map((l) => l.replace(/\s+$/, '')).join('\n');
  return s.replace(/\n{3,}/g, '\n\n').trim();
}

// 本文ハッシュ（sha256 先頭16桁）。台帳 hashes の値。
export function bodyHash(raw) {
  return hash16(normalizeBody(raw));
}

// 旧 /docs リンクを public/_redirects の転送先へ置き換えてから取る本文ハッシュ。
// 本番は旧 /docs を新 URL へ 301 で転送しクエリ（UTM）も保つので、live に残る旧リンクと原稿の新リンクは
// 読者から見て同じ行き先になる。記録時の版とこの値が一致すれば、差分は「301 で等価な張り替えだけ」で、
// 再公開しなくても live は壊れていない（2026-09-24: PR #598 の張り替えで要再公開が 674 本になり、
// 本当に要る 404 修正の 1 本が埋もれた・DN-0297）。
export function canonBodyHash(raw, routes = loadSiteRoutes()) {
  return hash16(rewriteLegacySiteLinks(normalizeBody(raw), routes).text);
}

/**
 * 本文 drift を分類する。recCanon は記録時の版の canonBodyHash（台帳 canonHashes か git 履歴から復元）。
 *   synced     … 記録時と同じ本文
 *   equivalent … 差分は 301 で等価な旧 /docs → 新 URL の張り替えだけ
 *   drift      … それ以外の変更（要再公開）
 *   unjudged   … recCanon が分からず等価か判定できない（呼び出し側は要再公開として扱う）
 */
export function classifyBodyDrift({ rec, cur, recCanon, curCanon }) {
  if (rec === cur) return 'synced';
  if (!recCanon) return 'unjudged';
  return recCanon === curCanon ? 'equivalent' : 'drift';
}

// 台帳 canonHashes[path] の値。of（元にした本文ハッシュ）が hashes[path] と一致するときだけ有効で、
// 本文ハッシュだけ更新された古い値を等価判定に使わない。_redirects を読めないときは null（記録しない）。
export function canonEntry(raw, routes = loadSiteRoutes()) {
  return routes.loaded ? { of: bodyHash(raw), canon: canonBodyHash(raw, routes) } : null;
}

// ファイルが無いときだけ初期状態。読めない・形が違うときは投げる（初期状態とみなすと、次の記録が全行を消す・DN-1552）。
export function loadState(file = STATE) {
  if (!existsSync(file)) return { version: 1, hashes: {} };
  const st = parseJson(readFileSync(file, 'utf8'), file);
  if (!st?.hashes || typeof st.hashes !== 'object') throw new Error(`${file}: hashes が無い（台帳の形が違う）`);
  return st;
}
export function saveState(st) {
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(st, null, 2) + '\n');
}

// 記録できなかった理由は黙って捨てない（台帳が壊れていれば上書きせずここへ来る）。
function notRecorded(e) {
  console.error(`[hash] 台帳に記録できない: ${e.message}`);
  return false;
}

// 公開/フル本文更新スクリプトが「live へ反映成功した」直後に呼ぶ。当該記事の現本文ハッシュを記録し in-sync 化。
// filePath = content/note/.../article.md（リポジトリ相対）。best-effort（失敗しても公開処理は妨げない）。
// 注意: CTA だけを追記する note-append-cta は本文全体を反映しないため呼ばない（フル反映のみ in-sync 化）。
export function recordPublishedHash(filePath) {
  try {
    const key = String(filePath).replaceAll('\\', '/'); // Windows の \ を state キー(/)に正規化（重複キー防止）
    const raw = readFileSync(key, 'utf8');
    const st = loadState();
    st.hashes[key] = bodyHash(raw);
    // 浅い clone の CI でも等価判定できるよう、記録時の版の canon も残す（git 履歴を引かずに済む）
    const canon = canonEntry(raw);
    if (canon) (st.canonHashes ||= {})[key] = canon; else if (st.canonHashes) delete st.canonHashes[key];
    st.updatedAt = todayJst();
    saveState(st);
    return true;
  } catch (e) { return notRecorded(e); }
}

// ---- ハッシュタグ再公開ドリフト（本文とは別トラック。tagHashes: {hashtagsPath→hash}） ----
// タグはハッシュタグファイル（hashtags.txt / 型別 hashtags-<type>.txt）に持ち、本文 hash には含まれない。
// note-publish が公開時にタグを適用するため、公開時にこのタグ hash を記録し in-sync 化する。
// note-update-body はタグを適用しないので呼ばない（本文のみ反映）。

// タグ集合の正規化 hash。行/空白で分割し # 除去・重複除去・ソート（順序非依存）。
export function tagsHashRaw(raw) {
  const seen = new Set();
  for (const line of String(raw).split(/\r?\n/)) {
    for (const tok of line.split(/\s+/)) {
      const t = tok.trim().replace(/^#/, '');
      if (t) seen.add(t);
    }
  }
  const norm = [...seen].sort().join('\n');
  return createHash('sha256').update(norm, 'utf8').digest('hex').slice(0, 16);
}

// hashtags ファイルパス → タグ hash（読めなければ null）。
export function tagsHashFile(hashtagsPath) {
  try { return tagsHashRaw(readFileSync(String(hashtagsPath).replaceAll('\\', '/'), 'utf8')); }
  catch { return null; }
}

// hashtags ファイルの現タグ hash を tagHashes に記録し in-sync 化。best-effort。
export function recordPublishedTagHash(hashtagsPath) {
  try {
    const key = String(hashtagsPath).replaceAll('\\', '/');
    const h = tagsHashFile(key);
    if (h == null) return false;
    const st = loadState();
    (st.tagHashes ||= {})[key] = h;
    st.updatedAt = todayJst();
    saveState(st);
    return true;
  } catch (e) { return notRecorded(e); }
}

// ---- live 影響メタ（frontmatter）ドリフト（metaHashes: {articlePath→hash}） ----
// 本文 hash は frontmatter を丸ごと落とすため、**note 上の見え方を変えるメタ変更が検知できなかった**。
// 実際に live を変えるのは次の 3 つ（題名は自動で反映できる別トラック titleHashes・下記）。noteUrl/noteId/notePublishedAt/noteStatus は
// 「公開した結果」なので含めない（含めると公開直後に必ず drift になる）。カバーの文言（coverTitle / cover）は
// カバートラック（coverHashes・下記）が描画入力ごと見るので、ここには入れない（2026-09-29・二重判定の解消）。
//   price      … 価格（note-article-price-sweep / note-edit）
//   notePricing… 有料/無料（同上）
//   paidBoundary … 有料境界の基準 H2（note-update-body --boundary-h2）
export const LIVE_META_KEYS = ['notePricing', 'price', 'paidBoundary'];

/**
 * frontmatter から live 影響キーだけを抜き出して正規化ハッシュ。cover は複数行ブロックなので行継続も拾う。
 * keys は既定で LIVE_META_KEYS。キーを足す前に記録した値と比べる（足す前に in-sync だったか）ときだけ旧キーを渡す。
 */
export function metaHash(raw, keys = LIVE_META_KEYS) {
  const m = String(raw).replace(/^\ufeff/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return createHash('sha256').update('', 'utf8').digest('hex').slice(0, 16);
  const lines = m[1].replace(/\r\n/g, '\n').split('\n');
  const picked = [];
  let capturing = false;
  for (const line of lines) {
    const key = (line.match(/^([a-zA-Z0-9_]+):/) || [])[1];
    if (key) capturing = keys.includes(key);
    else if (!/^\s/.test(line)) capturing = false; // インデントされていない継続行は別要素
    if (capturing) picked.push(line.replace(/\s+$/, ''));
  }
  return createHash('sha256').update(picked.join('\n'), 'utf8').digest('hex').slice(0, 16);
}

// ---- アセット（本文画像・PDF 添付）ドリフト（assetHashes: {articlePath→hash}） ----
// note へ載る「ファイルの実体」は markdown に現れない。同じパス・同じ記法のまま**中身だけ**
// 差し替えると本文ハッシュが変わらず、live には古い画像/PDF が残り続ける。
//   - 本文画像: note-update-body が毎回アップロードし直す（insertImagesAtPlaceholders）
//   - PDF:      note-attach-file で添付
// 対象は「本文が実際に参照している画像」＋「記事 dir/pdf/ 配下の PDF」。カバーは含めない（カバートラックが見る）。
// dir 全走査にしないのは、未使用ファイルの増減で偽の drift を出さないため。
const PDF_RE = /\.pdf$/i;

/**
 * 退避台帳（DN-0111）。カバー PNG と配布 PDF は R2 へ出して Git 追跡から外したので、
 * ディスクを読むだけだと **実体が無いマシンで全記事が偽ドリフト**になる
 * （readdir に出ない＝ハッシュの材料が減る／read できない＝MISSING になる）。
 *
 * 台帳の sha256 は同じバイト列から採ったものなので、先頭 16 桁は
 * ローカルで計算した値と**必ず一致する**。差し替えてもハッシュは動かない。
 * asset-storage.mjs を import せず JSON を直読みするのは、この lib が
 * pre-commit の軽い経路からも呼ばれるため。
 */
const OFFLOADED = (() => {
  const map = new Map();
  // R2 台帳（カバー PNG）と Drive 台帳（配布 PDF・2026-09-05 に移設）の両方。どちらも repo 相対パスがキー。
  for (const file of ['.claude/state/assets/manifest.json', '.claude/state/assets/drive-manifest.json']) {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8'));
      for (const [logical, e] of Object.entries(raw.entries || {})) {
        if (e.sha256 && !map.has(logical)) map.set(logical, e.sha256);
      }
    } catch { /* 台帳が無い環境では従来どおりディスクだけを見る */ }
  }
  return map;
})();

const norm = (p) => String(p).replaceAll('\\', '/').replace(/^\.\//, '');

/** 本文から参照されている画像の相対パス（![](...) と <img src="...">・外部 URL は除く）。 */
export function referencedImages(raw) {
  const body = String(raw).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  const out = new Set();
  for (const m of body.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)) out.add(m[1]);
  for (const m of body.matchAll(/<img[^>]*\ssrc=["']([^"']+)["']/g)) out.add(m[1]);
  return [...out].filter((u) => !/^https?:\/\//.test(u));
}

/**
 * 記事パス → live へ持ち込むファイル実体の部品（label → 内容ハッシュ 16 桁）。
 * 実体は「手元のファイル」を先に、無ければ退避台帳の sha256 を使う（どちらも同じバイト列の値）。
 *   ledgerOnly … 手元に無く台帳の値だけで決めた部品（台帳が古いと、公開した版と食い違いうる）
 *   unplaced   … magazine-pdf.json が pdf/ に作ると定めた配布 PDF なのに、手元にも台帳にも無いもの（版を照合できない）
 * root は台帳・ファイルを引く基準（既定は cwd）。offloaded はテスト用に差し替える。
 */
export function assetParts(articlePath, { root = '', offloaded = OFFLOADED } = {}) {
  const key = String(articlePath).replaceAll('\\', '/');
  const dir = dirname(key);
  const at = (rel) => (root ? `${root}/${rel}` : rel);
  const parts = {}, ledgerOnly = [], unplaced = [];
  const add = (label, rel) => {
    try { parts[label] = createHash('sha256').update(readFileSync(at(rel))).digest('hex').slice(0, 16); return; }
    catch { /* ローカルに無い。退避済みかを見る */ }
    const sha = offloaded.get(norm(rel));
    if (sha) { parts[label] = sha.slice(0, 16); ledgerOnly.push(label); return; }
    parts[label] = 'MISSING'; // 参照しているのに手元にも台帳にも無い＝それ自体ドリフト
  };
  // 1. 本文が参照している画像。同名の SVG がある図は SVG が正本で、上げる PNG は投稿のたびに作る
  //    （note-figure-png.mjs）ので、SVG の中身と変換の版でハッシュする（PNG は Git に無い）
  try {
    for (const rel of referencedImages(readFileSync(at(key), 'utf8')).sort()) {
      const target = rel.startsWith('/') ? `.${rel}` : `${dir}/${rel}`;
      const svg = figureSvgFor(at(target));
      if (svg) {
        parts[`body/${rel}`] = `svg${NOTE_FIGURE_RENDER_VERSION}:${createHash('sha256').update(readFileSync(svg)).digest('hex').slice(0, 16)}`;
        continue;
      }
      // 著者バナーは記事の img/ に実体が無く、更新側（note-images.mjs）が原本から引く。照合も同じ解決で引く
      // （引かないと MISSING になり、原本を差し替えても改訂と判定されない・DN-1485）
      if (!existsSync(at(target))) {
        const origin = resolveAuthorBannerOrigin(resolve(at(target)));
        if (origin) { parts[`body/${rel}`] = createHash('sha256').update(readFileSync(origin)).digest('hex').slice(0, 16); continue; }
      }
      add(`body/${rel}`, target);
    }
  } catch { /* 読めなければ後段だけで判定 */ }
  // 2. PDF（記事 dir 直下と dir/pdf）
  for (const sub of ['', 'pdf']) {
    const d = sub ? `${dir}/${sub}` : dir;
    // dir ごと退避されていることがあるので existsSync では弾かない（namesIn が台帳から拾う）
    let disk = []; try { disk = readdirSync(at(d)); } catch { /* dir ごと退避されている場合がある */ }
    const dd = norm(d).replace(/\/$/, '') + '/';
    const names = new Set(disk);
    for (const k of offloaded.keys()) if (k.startsWith(dd) && !k.slice(dd.length).includes('/')) names.add(k.slice(dd.length));
    for (const n of [...names].sort()) if (PDF_RE.test(n)) add(`${sub}/${n}`, `${d}/${n}`);
  }
  const expected = expectedPdfName(key, root || undefined);
  if (expected && !(`pdf/${expected}` in parts)) unplaced.push(`pdf/${expected}`);
  const sibling = [...siblingPdfNames(key, root || undefined)].flatMap((n) => [`/${n}`, `pdf/${n}`]);
  return { parts, ledgerOnly, unplaced, sibling, hash: joinAssetParts(parts) };
}

// 順序は従来の assetHash と同じ（本文画像→直下 PDF→pdf/ PDF の挿入順）ので、記録済みハッシュと互換
function joinAssetParts(parts) {
  const list = Object.entries(parts).map(([label, h]) => `${label}:${h}`);
  return list.length ? createHash('sha256').update(list.join('|'), 'utf8').digest('hex').slice(0, 16) : 'none';
}

/** 記事パス → live へ持ち込むファイル実体の内容ハッシュ（対象が無ければ 'none'）。 */
export function assetHash(articlePath, opts) {
  return assetParts(articlePath, opts).hash;
}

/**
 * 公開時に記録したアセット（記録ハッシュ rec・部品 recParts）と今の手元・台帳を比べる。
 *   same       … 一致（PDF を取り寄せる前でも後でも、同じ版なら同じ）
 *   drift      … 実際に変わった（手元か台帳で確認できる部品の内容が記録と違う・部品が増減した）
 *                同じフォルダの別の記事の PDF（cur.sibling）だけが変わったときは、自分の添付は変わっていないので same
 *   unverified … 照合できない（記録の部品が手元にも台帳にも無い／部品を記録していない記録でハッシュが違い、
 *                手元に無い PDF が絡む）。反映済みにも反映待ちにもしない
 */
export function assetVerdict(rec, recParts, cur) {
  if (rec === cur.hash) return { state: 'same', labels: [] };
  const weak = [...cur.unplaced, ...cur.ledgerOnly];
  if (!recParts) return weak.length ? { state: 'unverified', labels: weak } : { state: 'drift', labels: [] };
  const changed = [], unverified = [];
  const sibling = new Set(cur.sibling);
  // 記録が MISSING の部品は、公開時の照合が実体を引けなかっただけ（著者バナーの原本を引く前の記録・DN-1485）。
  // いま実体が見えても「変わった」とは数えず、次の公開で実ハッシュに置き換わるのを待つ（一斉に改訂にしない）。
  let adopted = 0, others = 0;
  for (const [l, h] of Object.entries(cur.parts)) {
    if (recParts[l] === h) continue;
    if (recParts[l] === 'MISSING') { adopted++; continue; }
    if (sibling.has(l)) { others++; continue; }
    changed.push(l);
  }
  for (const l of Object.keys(recParts)) {
    if (l in cur.parts) continue;
    // pdf/ は Git に無い置き場。同じマガジンの別の回の PDF は記事ごとの期待名に入らず unplaced に出ないので、
    // 記録にある pdf/ の PDF が手元から無いだけなら取り寄せ前の照合不能に倒す（DN-1493）。中身が違えば上の drift で検出する
    (cur.unplaced.includes(l) || /^pdf\/.+\.pdf$/i.test(l) ? unverified : changed).push(l);
  }
  if (changed.length) return { state: 'drift', labels: changed };
  if (unverified.length) return { state: 'unverified', labels: unverified };
  return adopted || others ? { state: 'same', labels: [] } : { state: 'drift', labels: [] };
}

// ---- 題名（titleHashes: {articlePath→hash}） ----
// 題名の正本は frontmatter の title。meta（価格・境界）は人が反映する（止める）のに対し、題名は週次の同期
// （note-update-body --sync の title 部品）が自動で note へ反映するので、別トラックにする（2026-10-01）。
// note 側で直接直されたずれは、週次 CI の note-reconcile-title-price がこの記録を外して「未反映」に戻し、原稿の題名で上げ直させる。
export const TITLE_LIVE_MISMATCH = 'live-mismatch';
/** frontmatter の title の値（引用符を外す）。無ければ空文字 */
export function fmTitle(raw) {
  const m = String(raw).replace(/^\ufeff/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const t = m?.[1].match(/^title:[ \t]*(?:"(.*?)"|'(.*?)'|(.+?))[ \t]*\r?$/m);
  return t ? (t[1] ?? t[2] ?? t[3] ?? '') : '';
}
/** 題名の文字列そのものの短縮ハッシュ */
export function titleTextHash(title) {
  return hash16(String(title));
}
export function titleHash(raw) {
  return titleTextHash(fmTitle(raw));
}
export function recordPublishedTitleHash(filePath) {
  try {
    const key = String(filePath).replaceAll('\\', '/');
    const raw = readFileSync(key, 'utf8');
    if (!fmTitle(raw)) return false;
    const st = loadState();
    (st.titleHashes ||= {})[key] = titleHash(raw);
    st.updatedAt = todayJst();
    saveState(st);
    return true;
  } catch (e) { return notRecorded(e); }
}

/** meta / asset の現ハッシュを記録して in-sync 化。反映系スクリプトが成功直後に呼ぶ。 */
export function recordPublishedMetaHash(filePath) {
  try {
    const key = String(filePath).replaceAll('\\', '/');
    const st = loadState();
    (st.metaHashes ||= {})[key] = metaHash(readFileSync(key, 'utf8'));
    st.updatedAt = todayJst();
    saveState(st);
    return true;
  } catch (e) { return notRecorded(e); }
}
export function recordPublishedAssetHash(filePath) {
  try {
    const key = String(filePath).replaceAll('\\', '/');
    const st = loadState();
    const cur = assetParts(key);
    (st.assetHashes ||= {})[key] = cur.hash;
    (st.assetParts ||= {})[key] = cur.parts;
    st.updatedAt = todayJst();
    saveState(st);
    return true;
  } catch (e) { return notRecorded(e); }
}

// ---- カバー（coverHashes: {articlePath→記録} / magazineCovers: {magazine:ID→記録}） ----
// note 上のカバーとして何を登録したか。記録 = { noteKey, design, inputHash, sha256, liveUrl, registeredAt }。
// 判定（デザイン版・描画入力・note 上の画像 URL との照合）は scripts/lib/note-cover-live.mjs。
// 手元の PNG の有無は見ない（Git 管理外で checkout ごとに違う）。
export function readCoverRecords() {
  const st = loadState();
  return { articles: st.coverHashes || {}, magazines: st.magazineCovers || {} };
}
export function saveCoverRecords({ articles, magazines }) {
  const st = loadState();
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));
  st.coverHashes = sorted(articles);
  st.magazineCovers = sorted(magazines);
  st.updatedAt = todayJst();
  saveState(st);
}
