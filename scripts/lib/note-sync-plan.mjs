// note-sync-plan.mjs — 公開済み note 記事ごとに「何が未反映か」と「なぜ止まっているか」を 1 か所で決める。
//
// note の記事は本文・カバー・タグを別々の道具で直すと、そのたびにエディタを開いて「更新する」を押すことになる。
// ここで記事単位に未反映のもの（parts）をまとめ、note-update-body --sync が 1 回の更新で全部を反映する。
// 週次の note-sync-routine（Mac）・管理画面（/content/note-sync）・CLI（note-sync-plan）が同じ判定を使う。
//
// 材料（すべてオフライン。note の公開 API は見ない）:
//   本文・タグ・設定・画像/PDF … check-note-republish --json（再公開台帳 note-republish-hashes.json との差）
//   カバー                     … 台帳の coverHashes × 描画入力（note-cover-inventory）× デザイン版
//   中断                       … .claude/state/note-update-aborted.json
// note 上に今カバーが付いているか（画像が消えた等）は公開 API が要るので、CI の check-note-sync が見る。
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { readJson, writeJson } from './json-io.mjs';
import { dirname, join, relative, sep } from 'node:path';
import { deliveryCopy, deliveryProblem, matchesDelivery } from './note-delivery-copy.mjs';
import { syncPriorities } from './note-sync-priority.mjs';
import { parseNoteArticle } from './note-frontmatter.mjs';
import { extractBodyImages } from './note-images.mjs';
import { loadNoteCoverInventory } from './note-cover-inventory.mjs';
import { coverInputHash, designVersions, readLedger, sameImage } from './note-cover-live.mjs';

/**
 * 1 記事の更新に上限時間を課す。エディタの操作が応答せず無言で止まると、バッチ全体が止まったまま
 * 誰も気づかない（2026-11-27・DN-1313）。超えたら中断として記録し、{ timedOut: true } を返す。
 * 時間内に終われば結果をそのまま返し、タイマーは必ず片づける。
 */
export async function runWithArticleTimeout(work, noteId, timeoutMs, recordAbort) {
  let timer;
  const timedOut = new Promise((r) => { timer = setTimeout(() => r('timeout'), timeoutMs); });
  try {
    const result = await Promise.race([work(), timedOut]);
    if (result === 'timeout') {
      recordAbort(noteId, 'article-timeout');
      return { timedOut: true };
    }
    return { timedOut: false, result };
  } finally {
    clearTimeout(timer);
  }
}

const ABORT_LEDGER = '.claude/state/note-update-aborted.json';
const DRIVE_MANIFEST = '.claude/state/assets/drive-manifest.json';
// 保存前に止まる中断（エディタの本文を汚さない）＝自動で再試行してよい。note-update-body もこの集合を使う。
//   img-settle / img-lost … 画像の CDN 確定待ちで止まった　pdf-missing … 貼り直す PDF が手元に無い（本文を触る前）
//   cover-failed … カバーの差し替えを確認できない（本文を触る前。次回また差し替える）　tags-unreadable … タグを読めない（保存前）
//   toc-failed … 目次を入れられない（保存前）
export const SAFE_ABORTS = new Set(['img-settle', 'img-lost', 'pdf-missing', 'cover-failed', 'tags-unreadable', 'title-failed', 'title-missing', 'toc-failed', 'attachment-daily-limit']);

/** 止まっている理由の語彙。label＝管理画面の表示、action＝直し方（人が読む 1 行）。 */
export const BLOCKERS = {
  approval: { label: '原稿の公開承認待ち', action: '承認された原稿だけ publicationHold を削除し、同期の対象と変更点を再確認する。診断士の公開中の6本は外さない（note-correction-procedure.md「全文を非公開で持つ公開中の記事」）' },
  aborted: { label: '前回の更新が途中で止まった', action: 'note の公開ページを確認し、問題なければ note-update-body --sync --article <path> --force-retry --commit' },
  'trial-guard': { label: '会員特典マガジン内の無料記事（公開範囲の指定が要る）', action: '誰でも読めるなら frontmatter に memberTrial: bottom、全文を会員限定にするなら memberTrial: lock を書く' },
  'image-missing': { label: '本文の画像ファイルが手元に無い', action: '画像を記事の img/ に戻す（意図して外すなら本文から画像行を消す）' },
  'pdf-version': { label: '指定された配布PDFを確認できない', action: '生成設定とDrive台帳のSHA-256を照合し、pdf/ に指定版を復元する。記事直下の旧版は使わない' },
  'asset-unverified': { label: '添付の版を手元・Drive台帳で照合できない（配置の差で、改訂とは限らない）', action: '配布 PDF を取り寄せた環境で check-note-republish --record-asset-parts を回して部品を記録する。改訂と分かるまで一括再公開の対象にしない' },
  boundary: { label: '有料境界の基準にする見出しが本文に無い', action: 'frontmatter の paidBoundary に境界の直後に来る H2 の先頭（正規表現）を書く' },
  meta: { label: '価格・有料/無料・有料境界の設定が変わった（note 側で直接変えられた場合を含む）', action: '原稿の価格を正として node scripts/note/note-article-price-sweep.mjs で note へ反映してから同期する' },
};

/** 中断台帳の行。ファイルが無いときだけ空。読めない・形が違うときは投げる（空とみなすと中断の記録が消える・DN-1552）。 */
export function readAborted(root) {
  if (!existsSync(join(root, ABORT_LEDGER))) return [];
  const ledger = readJson(root, ABORT_LEDGER);
  if (!Array.isArray(ledger?.aborted)) throw new Error(`${ABORT_LEDGER}: aborted の配列が無い`);
  return ledger.aborted;
}

/** 中断を記録する（同じ記事の前の行は置き換える）。書けないときは投げる。 */
export function recordAbort(root, noteId, reason) {
  const rest = readAborted(root).filter((a) => a.noteId !== noteId);
  rest.push({ noteId, reason: String(reason).slice(0, 120), at: new Date().toISOString().slice(0, 19) });
  writeJson(root, ABORT_LEDGER, { aborted: rest });
}

/** 反映できた記事を中断台帳から外す。 */
export function clearAborted(root, noteId) {
  const aborted = readAborted(root);
  const left = aborted.filter((a) => a.noteId !== noteId);
  if (left.length !== aborted.length) writeJson(root, ABORT_LEDGER, { aborted: left });
}

function driveEntries(root) {
  try { return JSON.parse(readFileSync(join(root, DRIVE_MANIFEST), 'utf8')).entries || {}; }
  catch { return {}; }
}

// 旧版しか手元にない場合も、照合済みの配布版だけを取り寄せる。
// 同名の未確認ファイルや台帳との不一致があれば本文同期を止める。
export function deliveryForSync(copy, root, entries) {
  const path = relative(root, copy.path).split(sep).join('/');
  const entry = entries[path];
  if (entry?.group !== 'note-delivery-pdf' || entry.sha256 !== copy.sha256 ||
      (existsSync(copy.previous) && !matchesDelivery(copy.previous, copy.previousSha256))) {
    return { pdfVersionProblem: true };
  }
  if (!existsSync(copy.path)) return { pdfLocal: false, pdfPending: true, pdfPullPath: path };
  return { pdfLocal: true, pdfVersionProblem: Boolean(deliveryProblem(copy)) };
}

/** Drive vault に預けてある配布 PDF がある記事 dir（記事 dir 直下か pdf/ 配下）。 */
export function drivePdfDirs(root, entries = driveEntries(root)) {
  const dirs = new Set();
  for (const k of Object.keys(entries)) {
    if (!/\.pdf$/i.test(k)) continue;
    const d = dirname(k);
    dirs.add(d.endsWith('/pdf') ? dirname(d) : d);
  }
  return dirs;
}

/**
 * 台帳にある配布 PDF のうち、手元に無いものが記事の dir（直下か pdf/）にあるか。
 * 1 つの dir に複数の記事の PDF が並ぶので、「1 本でも手元にある」では自分の PDF があるとは言えない。
 */
export function vaultPdfMissing(root, dir, entries) {
  return Object.keys(entries).some((k) => /\.pdf$/i.test(k) && (dirname(k) === dir || dirname(k) === `${dir}/pdf`) && !existsSync(join(root, k)));
}

/**
 * 本文を上げ直すとき配布 PDF の実体（手元 or Drive vault）を要する記事か。純関数。
 * 本文が「印刷用PDF」等に触れているだけ（もくじが別商品の PDF を紹介する等）では要らない。
 * 添付が期待されるのは実体が手元か台帳にあるときだけ（check-note-attachments の expectedPdfs と同じ考え方）。
 * 約束だけで取り寄せを要求すると、台帳に 0 件の記事が drive-vault-sync の「0 件」で止まる（DN-1347）。
 */
export function isPdfPending({ localPdfs = [], driveHas = false }) {
  return localPdfs.length > 0 || Boolean(driveHas);
}

function republishReport(root) {
  const out = execFileSync(process.execPath, ['scripts/checks/check-note-republish.mjs', '--json'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(out);
}

/**
 * 記事 1 本の状態。純関数（テストから直接呼ぶ）。
 * @param {{ bodyReason: string|null, assetDrift: boolean, assetUnverified?: boolean, tagDrift: boolean, titleDrift?: boolean, metaDrift: boolean, coverReason: string|null,
 *           abort: {reason: string}|null, imageMissing: string[], pdfPending: boolean, pdfLocal: boolean, pdfVersionProblem?: boolean, retryBoundary?: boolean,
 *           memberTrial?: string|null, boundaryMissing?: boolean }} s
 * @returns {{ parts: string[], reasons: object, status: 'synced'|'ready'|'blocked', blocker: string|null, needsPdfPull: boolean }}
 */
export function classifySync(s) {
  const reasons = {};
  if (s.bodyReason) reasons.body = s.bodyReason;
  else if (s.assetDrift) reasons.body = 'asset'; // 本文の画像・PDF の中身だけが変わった＝本文ごと上げ直す
  if (s.coverReason) reasons.cover = s.coverReason;
  if (s.tagDrift) reasons.tags = 'drift';
  // 題名は原稿の title を note へ上げ直す（本文を触らずタイトル欄だけ差し替えて「更新する」）
  if (s.titleDrift) reasons.title = 'drift';
  const parts = Object.keys(reasons);
  if (s.publicationHold) return { parts, reasons, status: 'blocked', blocker: 'approval', needsPdfPull: false };
  if (s.metaDrift) return { parts, reasons, status: 'blocked', blocker: 'meta', needsPdfPull: false };
  // 添付の版を照合できない記事は、ほかに反映する部品が無い限り「反映済み」にも「反映待ち」にもせず止める
  if (!parts.length && s.assetUnverified) return { parts, reasons, status: 'blocked', blocker: 'asset-unverified', needsPdfPull: false };
  if (!parts.length) return { parts, reasons, status: 'synced', blocker: null, needsPdfPull: false };
  // 会員特典の公開範囲は frontmatter の memberTrial を書けば解消する（中断台帳は次の成功で消える）
  const trialResolved = s.abort?.reason === 'trial-guard' && s.memberTrial;
  const retryBoundary = s.abort?.reason === 'boundary' && s.retryBoundary;
  if (s.abort && !SAFE_ABORTS.has(s.abort.reason) && !trialResolved && !retryBoundary) {
    const blocker = s.abort.reason === 'trial-guard' ? 'trial-guard' : s.abort.reason === 'boundary' ? 'boundary' : 'aborted';
    return { parts, reasons, status: 'blocked', blocker, needsPdfPull: false };
  }
  if (reasons.body && s.boundaryMissing) return { parts, reasons, status: 'blocked', blocker: 'boundary', needsPdfPull: false };
  if (reasons.body && s.imageMissing.length) return { parts, reasons, status: 'blocked', blocker: 'image-missing', needsPdfPull: false };
  // PDF を配る記事の本文更新は、live の添付を貼り直すために PDF の実体が手元に要る。Mac の週次は Drive から取り寄せる。
  if (reasons.body && s.pdfVersionProblem) return { parts, reasons, status: 'blocked', blocker: 'pdf-version', needsPdfPull: false };
  const needsPdfPull = Boolean(reasons.body && s.pdfPending && !s.pdfLocal);
  return { parts, reasons, status: 'ready', blocker: null, needsPdfPull };
}

export function uniquePaidBoundary(body, paidBoundary) {
  if (!paidBoundary?.trim()) return false;
  const heading = new RegExp('^##\\s+(' + paidBoundary + ')');
  return String(body).split('\n').filter(line => heading.test(line.trim())).length === 1;
}

/**
 * 公開済み全記事の同期計画。
 * @returns {Promise<{ items: object[], counts: object, design: object }>}
 */
export async function buildSyncPlan(root = process.cwd(), { retryBoundaryPath } = {}) {
  const rep = republishReport(root);
  const bodySet = new Map();
  for (const f of rep.driftFiles || []) bodySet.set(f, 'drift');
  for (const f of rep.unjudgedDriftFiles || []) bodySet.set(f, 'drift');
  for (const f of rep.unknownFiles || []) bodySet.set(f, 'unrecorded');
  const asset = new Set(rep.assetDriftFiles || []);
  const assetUnverified = rep.assetUnverifiedLabels || {};
  const meta = new Set(rep.metaDriftFiles || []);
  const titleSet = new Set(rep.titleDriftFiles || []);
  // タグの drift は hashtags*.txt のパスで出る。記事パスへ引き直す（hashtags-II1.txt → article-II1.md）。
  const tagArticles = new Set((rep.tagDriftFiles || []).map((p) => p.replace(/hashtags(-[^/]+)?\.txt$/, (_, s) => `article${s || ''}.md`)));

  const { targets } = await loadNoteCoverInventory(root);
  const ledger = readLedger();
  const design = designVersions(root);
  const aborted = new Map(readAborted(root).map((a) => [a.noteId, a]));
  const entries = driveEntries(root);
  const drivePdf = drivePdfDirs(root, entries);

  const items = [];
  for (const t of targets) {
    if (t.kind !== 'article' || !t.noteId) continue;
    const path = t.source;
    let a;
    try { a = parseNoteArticle(join(root, path)); } catch { continue; }
    if (!a.data.noteUrl && !a.data.noteId) continue;
    const rec = ledger.articles[path];
    const coverReason = !rec || rec.noteKey !== t.noteId ? 'unrecorded'
      : rec.design !== design.article ? 'design'
        : rec.inputHash !== coverInputHash(t) ? 'input' : null;
    const bodyReason = bodySet.get(path) || null;
    const imageMissing = bodyReason || asset.has(path)
      ? extractBodyImages(a.body, dirname(join(root, path))).missing.filter((m) => m.includes('ファイル無し'))
      : [];
    const copy = bodyReason || asset.has(path) ? deliveryCopy(path, root) : null;
    const pdf = copy ? deliveryForSync(copy, root, entries) : {
      pdfPending: isPdfPending({ localPdfs: a.localPdfs, driveHas: drivePdf.has(dirname(path)) }),
      pdfLocal: a.localPdfs.length > 0 && !vaultPdfMissing(root, dirname(path), entries),
    };
    const c = classifySync({
      publicationHold: String(a.data.publicationHold) === 'true',
      bodyReason, assetDrift: asset.has(path), assetUnverified: path in assetUnverified, tagDrift: tagArticles.has(path), titleDrift: titleSet.has(path), metaDrift: meta.has(path), coverReason,
      abort: aborted.get(t.noteId) || null, imageMissing, // 原稿が PDF に触れていなくても、Drive に預けた配布 PDF があれば note に添付がある（2026-09-29 工事21 で実測）
      ...pdf,
      retryBoundary: path === retryBoundaryPath && a.notePricing === 'paid' && uniquePaidBoundary(a.body, a.paidBoundary),
      memberTrial: a.data.memberTrial || null, boundaryMissing: a.notePricing === 'paid' && !hasBoundaryHeading(a.body, a.paidBoundary),
    });
    items.push({
      path, noteId: t.noteId, title: a.data.title || (a.body.match(/^#\s+(.+)$/m) || [])[1] || path,
      exam: path.split('/')[2] || '', pricing: a.notePricing || (a.isPaid ? 'paid' : 'free'), images: a.imageCount,
      ...c, ...(c.needsPdfPull && pdf.pdfPullPath ? { pdfPullPath: pdf.pdfPullPath } : {}),
      abort: aborted.get(t.noteId) || null, imageMissing,
      // 添付の差: revised＝実際に変わった／unverified＝照合できない（理由は照合できない添付の論理パス）
      assetState: asset.has(path) ? 'revised' : path in assetUnverified ? 'unverified' : null,
      ...(path in assetUnverified ? { assetUnverifiedFiles: assetUnverified[path] } : {}),
    });
  }
  return { items, counts: countPlan(items), design };
}

/** 状態・部品・止まっている理由ごとの件数。 */
export function countPlan(items) {
  const counts = { synced: 0, ready: 0, blocked: 0, pdfPull: 0, assetRevised: 0, assetUnverified: 0, parts: { body: 0, cover: 0, tags: 0, title: 0 }, blockers: {} };
  for (const i of items) {
    counts[i.status]++;
    if (i.needsPdfPull) counts.pdfPull++;
    if (i.assetState === 'revised') counts.assetRevised++;
    if (i.assetState === 'unverified') counts.assetUnverified++;
    if (i.status !== 'synced') for (const p of i.parts) counts.parts[p]++;
    if (i.blocker) counts.blockers[i.blocker] = (counts.blockers[i.blocker] || 0) + 1;
  }
  return counts;
}

/** 有料記事の本文を貼り替えると、境界を paidBoundary（既定: 試験問題|予想問題）の H2 の直前へ引き直す。その H2 が無いと保存前に止まる。 */
export function hasBoundaryHeading(body, paidBoundary) {
  const re = new RegExp('^##\\s+(' + (paidBoundary || '試験問題|予想問題') + ')');
  return String(body).split('\n').some((l) => re.test(l.trim()));
}

/**
 * note の公開 API で読んだ今のカバーを計画へ足す（CI の check-note-sync と Mac の週次が使う）。
 * カバーが無い → no-cover、台帳に記録した画像と違う → live-changed を cover の理由にする。取得できなかった記事は触らない。
 * @param {{items: object[]}} plan buildSyncPlan の戻り値（items を書き換える）
 * @param {Record<string, {eyecatch?: string|null, error?: string}>} liveArticles fetchLiveArticles の戻り値（記事パス→状態）
 */
export function withLiveCovers(plan, liveArticles) {
  const ledger = readLedger();
  let changed = 0;
  for (const item of plan.items) {
    const live = liveArticles[item.path];
    if (!live || live.error || item.reasons.cover) continue;
    const rec = ledger.articles[item.path];
    const reason = !live.eyecatch ? 'no-cover' : rec && sameImage(rec.liveUrl, live.eyecatch) === false ? 'live-changed' : null;
    if (!reason) continue;
    item.reasons.cover = reason;
    item.parts = Object.keys(item.reasons);
    if (item.status === 'synced') item.status = 'ready';
    changed++;
  }
  return changed;
}

/** 全原稿で売上を照合した後、反映待ちに限って並べる。同点・資料なしなら軽い更新を優先。 */
export function orderForRun(items, signals, only = null) {
  const priorities = syncPriorities(items, signals);
  const weight = (i) => (!i.parts.includes('body') ? 0 : i.images ? 2 : 1);
  return items.filter(i => i.status === 'ready' && (!only || i.path.startsWith(only)))
    .map(i => ({ ...i, priority: priorities.get(i) }))
    .sort((a, b) => b.priority.score - a.priority.score ||
      (b.priority.directYen ?? 0) - (a.priority.directYen ?? 0) ||
      (b.priority.pageViews ?? 0) - (a.priority.pageViews ?? 0) ||
      weight(a) - weight(b) || a.path.localeCompare(b.path))
    .map((i, index) => ({ ...i, rank: index + 1 }));
}
