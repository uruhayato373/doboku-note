/**
 * note-patch-route.mjs — 週次の同期で、部分更新（note-patch-body）に回せる記事を選び、結果を振り分ける。
 *
 * 部分更新は本文を消さないので PDF 添付に触れず、添付の上げ直し（1 日の上限）も Drive からの取り寄せも要らない。
 * 回すのは、台帳のハッシュに一致する版（＝公開中の原稿）が git にあり、差分が文の書き換えと段落の追加だけの記事。
 * 画像・PDF の中身が変わった記事と、前回の更新が途中で止まった記事は全文の貼り直しに回す
 * （添付の上限・PDF の欠けで止まった記事は、本文に触れる前に止まっているので部分更新でよい）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseNoteArticle } from './note-frontmatter.mjs';
import { DEFAULT_PAID_BOUNDARY } from './note-paid-boundary.mjs';
import { buildPatchOps } from './note-patch-plan.mjs';
import { findRecordedVersions } from './note-republish-history.mjs';
import { bodyHash, loadState } from './note-republish-hash.mjs';

const UNTOUCHED_ABORTS = new Set(['attachment-daily-limit', 'pdf-missing']);

/** @returns {{ patches: Map<string, object>, reasons: Map<string, string> }} 記事パス → note-patch-body の入力 1 件／回せない理由 */
export function planPatches(root, items) {
  const patches = new Map(); const reasons = new Map();
  const { hashes = {} } = loadState();
  const targets = [];
  for (const i of items) {
    if (!i.parts.includes('body')) continue;
    if (i.reasons.body !== 'drift') reasons.set(i.path, '公開中の版の記録が無い・画像か添付の中身が変わった');
    else if (i.assetState === 'revised') reasons.set(i.path, '画像か添付の中身が変わった');
    else if (i.abort && !UNTOUCHED_ABORTS.has(i.abort.reason)) reasons.set(i.path, '前回の更新が途中で止まっている');
    else targets.push({ file: i.path, rec: hashes[i.path] });
  }
  const { found } = targets.length ? findRecordedVersions(targets, { cwd: root }) : { found: new Map() };
  for (const { file, rec } of targets) {
    const old = found.get(file);
    if (!old) { reasons.set(file, '公開中の版が git の履歴に無い'); continue; }
    const now = readFileSync(join(root, file), 'utf8');
    const a = parseNoteArticle(join(root, file));
    const r = buildPatchOps(old, now, { paidBoundary: a.isPaid ? a.paidBoundary || DEFAULT_PAID_BOUNDARY : null });
    if (r.ops) patches.set(file, { article: file, baseHash: rec, afterHash: bodyHash(now), ops: r.ops });
    else reasons.set(file, r.reason);
  }
  return { patches, reasons };
}

/**
 * note-patch-body の結果を振り分ける。results が無い（ブラウザを開けなかった）ときは全部を全文の貼り直しへ回す。
 * 保存した後の確認で外れた記事は公開ページが変わっているので、自動では上書きせず失敗として人に見せる。
 * @returns {{ updated: object[], failed: object[], rest: object[] }} rest は全文の貼り直し（か残りの部品の更新）に回す記事
 */
export function classifyPatchRun(items, results) {
  const updated = []; const failed = []; const rest = [];
  const ok = new Map([...(results?.ok ?? []), ...(results?.already ?? [])].map((x) => [x.article, x]));
  const broken = new Map([
    ...(results?.failedAfterSave ?? []).map((x) => [x.article, `部分更新の保存後の確認で外れた（公開ページを見る）: ${x.reason}`]),
    ...(results?.unverified ?? []).map((x) => [x.article, '部分更新を保存したが、公開本文を確かめられていない']),
  ]);
  for (const item of items) {
    const entry = { path: item.path, parts: item.parts };
    if (broken.has(item.path)) failed.push({ ...entry, reason: broken.get(item.path) });
    else if (!ok.get(item.path)?.recorded) rest.push(item);
    else if (item.parts.length > 1) rest.push({ ...item, needsPdfPull: false }); // 本文は済み。カバー・タグ・題名だけが残る
    else updated.push({ ...entry, via: 'patch' });
  }
  return { updated, failed, rest };
}
