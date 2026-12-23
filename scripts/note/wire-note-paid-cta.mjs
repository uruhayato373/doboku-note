#!/usr/bin/env node
/**
 * wire-note-paid-cta.mjs
 * ---------------------------------------------------------------------------
 * 有料 note 記事の L3 CTA を「非購入者に見える位置」へ配線する冪等トランスフォーム。
 *
 * 背景（2026-07-31）:
 *   note の有料記事は paidBoundary 以降が paywall の中に入る。L3 の帰路 CTA（資格別
 *   L2 もくじ）は wire-note-funnel-cta が「記事末尾」に置く設計のため、有料記事では
 *   非購入者に一度も見えない。実測: n74c193d154e5 の無料本文 7,450 字に土木もくじ URL
 *   が不在。paid+published 251 本のうち 155 本が同状態、さらに 83 本はもくじ CTA 自体が
 *   未配線だった（magazines/ は audit-note-funnel の D1-D6 スコープ外で未監視）。
 *   note-funnel-architecture.md §37 が既に「有料単品記事は無料プレビュー域の
 *   カードが実質の回遊導線」と認めており、本スクリプトはそれを機械化したもの。
 *
 * やること（冪等・順序固定）:
 *   1. 著者権威画像の重複除去 — 冒頭と末尾に同一の `![...](img/...)` 行がある記事で
 *      2 枚目以降を削除。note は同一画像の 2 枚目 CDN 確定に失敗して本文更新が ABORT
 *      するため、ライブ反映の前提条件（2026-07-30 に手作業で行った処置の機械化）。
 *   2. L2 もくじ CTA を有料境界の直前（＝無料プレビューの末尾）へ移設 / 新規挿入。
 *   （旧 3. civil 二次系の記事末尾へのメンバーシップ CTA 追加は、2026-09-30 の合格ラボ撤退で廃止）
 *
 * どちらの資格でも、有料境界より前の本文から読者が辿れるリンク（note-reader-links.mjs）で戻り先を確かめる。
 * 管理欄の noteUrl・自分自身・コメント・コード・有料部分・非公開や別資格の行き先は数えない。
 * もくじのある資格は、そのもくじへのリンクが要る。
 *
 * 承認待ち: 公開反映を運営者の承認まで止めている不合格は .claude/config/note-paid-cta-pending.json に置く。
 * 件数を表示して通すが、一覧に無い不合格と、直ったのに残っている行は落とす（減らす方向だけ）。
 *
 * 使い方:
 *   node scripts/note/wire-note-paid-cta.mjs                 # dry-run（既定・書き込まない）
 *   node scripts/note/wire-note-paid-cta.mjs --apply         # 実書き込み
 *   node scripts/note/wire-note-paid-cta.mjs --check         # ゲート（要修正が残っていれば exit 1）
 *   node scripts/note/wire-note-paid-cta.mjs --list out.txt  # 変更した記事のパスを出力（ライブ反映用）
 *
 * 真実源: config/note-funnel.json（L2 URL・もくじ文面）
 *         .claude/knowledge/reference/note-funnel-architecture.md（原則）
 * ---------------------------------------------------------------------------
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { readDataset } from '../lib/dataset-io.mjs';
import { NOTE_CONTENT_ROOT, REPO_ROOT } from '../lib/repository-paths.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { backPath, loadNoteDirectory, noteIdOf, reconcilePending } from '../lib/note-reader-links.mjs';

const PENDING_PATH = join(REPO_ROOT, '.claude/config/note-paid-cta-pending.json');
const DEFAULT_BOUNDARY = '試験問題|予想問題';
const CFG = readDataset(REPO_ROOT, 'config.note-funnel');

const APPLY = process.argv.includes('--apply');
const CHECK = process.argv.includes('--check');
const LIST_OUT = (() => { const i = process.argv.indexOf('--list'); return i >= 0 ? process.argv[i + 1] : null; })();

const EXAMS = Object.entries(CFG.exams).map(([key, v]) => ({
  key,
  dir: v.articleGlob.replace(/\\/g, '/'),
  marker: `<!-- ${v.bottomCta.marker} -->`,
  block: v.bottomCta.text.split('\n'),
  l2Id: v.L2.noteId,
}));

const fmv = (raw, k) => { const m = raw.match(new RegExp('^' + k + ':[ \\t]*(.*)$', 'm')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : null; };

// 有料境界となる H2 の行番号（check-note-boundary.mjs と同じ prefix 一致ロジック）
function boundaryIdx(lines, boundary) {
  const alts = boundary.split('|').map((s) => s.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^##\s+(.+)$/);
    if (m && alts.some((a) => m[1].trim().startsWith(a))) return i;
  }
  return -1;
}
const lastNonBlank = (lines, from) => { let i = from; while (i >= 0 && lines[i].trim() === '') i--; return i; };

const stats = { scanned: 0, paid: 0, inspected: 0, notPaid: 0, unpublished: 0, dedupedImg: 0, movedMokuji: 0, insertedMokuji: 0, alreadyOk: 0, noBoundary: [], noExam: 0, noBackPath: [] };
const directory = loadNoteDirectory(REPO_ROOT);
const sourceIds = new Set();
function checkBackPath(file, raw, exam) {
  stats.inspected++;
  const r = backPath(raw, { sourceQuals: directory.qualsOfPath(file), targets: directory.targets, require: exam?.l2Id ?? null });
  if (!r.ok) stats.noBackPath.push({ file, id: fmv(raw, 'noteId') ?? noteIdOf(fmv(raw, 'noteUrl')), reason: r.reason });
}
const changed = [];

for (const abs of listFiles(NOTE_CONTENT_ROOT, { allowMissing: true, followLinks: true, match: (_p, name) => /^article(-[^/\\]+)?\.md$/.test(name) })) {
  const file = relative(REPO_ROOT, abs).split('\\').join('/');
  stats.scanned++;
  const raw = readFileSync(abs, 'utf8');
  sourceIds.add(fmv(raw, 'noteId') ?? noteIdOf(fmv(raw, 'noteUrl')));
  if (fmv(raw, 'notePricing') !== 'paid') { stats.notPaid++; continue; }
  // 公開判定は noteId / noteUrl の有無で行う（check-note-boundary.mjs と同一）。
  // 2026-07-31: 当初 noteStatus:'published' を必須にしていたが、この行を持たない
  // 公開済み記事が 326 本あり（577 中）、静かに検査対象から落ちていた。
  if (!fmv(raw, 'noteId') && !fmv(raw, 'noteUrl')) { stats.unpublished++; continue; }
  stats.paid++;

  const exam = EXAMS.find((e) => file.startsWith(e.dir + '/'));
  if (!exam) {
    // もくじ未定義の資格は自動配線できないが、戻り先の検査はする（2026-07-31、対象外として素通りした有料 8 本に導線が無かった）
    stats.noExam++;
    checkBackPath(file, raw, null);
    continue;
  }

  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const endsWithNewline = /\r?\n$/.test(raw);
  let lines = raw.split(/\r?\n/);
  if (endsWithNewline) lines.pop();
  const before = lines.join('\n');

  // --- 1. 同一画像の重複除去（2 枚目以降）---
  const seenImg = new Set();
  const kept = [];
  let removedImg = 0;
  for (const l of lines) {
    if (/^!\[/.test(l)) {
      if (seenImg.has(l)) { removedImg++; continue; }
      seenImg.add(l);
    }
    kept.push(l);
  }
  if (removedImg) {
    lines = kept.filter((l, i) => !(l.trim() === '' && kept[i - 1] !== undefined && kept[i - 1].trim() === ''));
    stats.dedupedImg++;
  }

  // --- 2. もくじ CTA を無料域（有料境界の直前）へ ---
  const bi = boundaryIdx(lines, fmv(raw, 'paidBoundary') || DEFAULT_BOUNDARY);
  if (bi < 0) { stats.noBoundary.push(file); checkBackPath(file, raw, exam); continue; }

  const mi = lines.findIndex((l) => l.trim() === exam.marker);
  let removedTailBlock = false;
  if (mi >= 0 && mi < bi) {
    stats.alreadyOk++;
  } else {
    if (mi >= 0) {
      // 既存ブロック（marker 〜 L2 URL 行）を撤去
      let ui = mi;
      while (ui < lines.length && !lines[ui].includes(exam.l2Id)) ui++;
      if (ui >= lines.length) { stats.noBoundary.push(file + ' (L2 URL 行が見つからない)'); checkBackPath(file, raw, exam); continue; }
      lines.splice(mi, ui - mi + 1);
      // 末尾に取り残された空行と区切り線を掃除
      let e = lastNonBlank(lines, lines.length - 1);
      lines.length = e + 1;
      if (lines[lines.length - 1] && lines[lines.length - 1].trim() === '---') lines.pop();
      let e2 = lastNonBlank(lines, lines.length - 1);
      lines.length = e2 + 1;
      removedTailBlock = true;
      stats.movedMokuji++;
    } else {
      stats.insertedMokuji++;
    }

    // 撤去でズレるので境界を取り直す
    const bi2 = boundaryIdx(lines, fmv(raw, 'paidBoundary') || DEFAULT_BOUNDARY);
    const prev = lastNonBlank(lines, bi2 - 1);
    const head = lines.slice(0, prev + 1);
    const tail = lines.slice(bi2);
    const sep = head[head.length - 1] && head[head.length - 1].trim() === '---' ? [] : ['', '---'];
    lines = [...head, ...sep, '', ...exam.block, '', ...tail];
  }

  const after = lines.join('\n');
  checkBackPath(file, after, exam); // 配線した後の本文で確かめる（--check は配線の要る記事を別に落とす）
  if (after === before) continue;
  changed.push(file);
  if (APPLY) writeFileSync(abs, lines.join(eol) + (endsWithNewline ? eol : ''), 'utf8');
}

// 原稿がこのリポジトリに無い公開済みの単品（非公開保管）。ソースでは検査できないので分母に入れて名指しする
const noSource = directory.products.filter((p) => p.single && !sourceIds.has(p.noteId));

console.log(`[wire-note-paid-cta] 走査 ${stats.scanned} 件 / paid+published(noteId有) ${stats.paid} 件を実検査`);
console.log(`  対象外: 有料でない ${stats.notPaid} 件・未公開 ${stats.unpublished} 件`);
console.log(`  戻り先の検査: 分母 ${stats.paid + noSource.length} 件（実検査 ${stats.inspected}・原稿なし未検査 ${noSource.length}）/ 不合格 ${stats.noBackPath.length} 件`);
if (noSource.length) console.log(`  原稿なし未検査（非公開保管。audit-note-funnel --live で公開の無料部分を確かめる）: ${noSource.map((p) => `${p.id}(${p.noteId})`).join(', ')}`);
const pending = JSON.parse(readFileSync(PENDING_PATH, 'utf8')).pending;
const back = reconcilePending(stats.noBackPath, pending);
if (back.waiting.length) {
  console.log(`  承認待ち ${back.waiting.length} 本（戻り先なし・公開反映の承認まで不合格のまま）: ${back.waiting.map((f) => f.id).join(', ')}`);
}
console.log(`  もくじ移設(有料域→無料域): ${stats.movedMokuji}`);
console.log(`  もくじ新規挿入(未配線)   : ${stats.insertedMokuji}`);
console.log(`  重複画像を除去した記事    : ${stats.dedupedImg}`);
console.log(`  既に無料域にあり(据置)    : ${stats.alreadyOk}`);
console.log(`  L2 もくじ未定義の資格     : ${stats.noExam} 件（もくじ自動配線は対象外・戻り先は検査済み）`);
if (stats.noBoundary.length) { console.log(`  有料境界を解決できず      : ${stats.noBoundary.length} 件`); stats.noBoundary.forEach((f) => console.log('    - ' + f)); }
console.log(`  => 変更対象 ${changed.length} 件 ${APPLY ? '(書き込み済み)' : '(dry-run・未書き込み)'}`);

if (stats.paid === 0) { console.error('[wire-note-paid-cta] FAIL: paid 記事を 1 件も検査していない（検査ゼロは PASS ではない）'); process.exit(1); }
if (LIST_OUT) { writeFileSync(LIST_OUT, changed.join('\n') + '\n', 'utf8'); console.log(`  -> ${LIST_OUT}`); }
if (CHECK && changed.length) { console.error(`[wire-note-paid-cta] FAIL: ${changed.length} 件の有料記事で L3 CTA が非購入者に見えない位置にある。 node scripts/note/wire-note-paid-cta.mjs --apply`); }
if (CHECK && stats.noBoundary.length) console.error(`[wire-note-paid-cta] FAIL: 有料境界か もくじ行を解決できない記事 ${stats.noBoundary.length} 件`);
if (CHECK && back.fresh.length) {
  console.error(`[wire-note-paid-cta] FAIL: 有料境界より前の本文に戻り先が無い有料記事 ${back.fresh.length} 件（承認待ちの一覧に無い）:`);
  for (const f of back.fresh) console.error(`    - ${f.file} (${f.id}): ${f.reason}`);
  console.error('  対処: 同じ資格のもくじか所属マガジンの URL（単独行）を有料境界の直前に置く。価格は本文に書かない（content-principles §14-c）');
}
if (CHECK && back.stale.length) console.error(`[wire-note-paid-cta] FAIL: 不合格でなくなった記事が承認待ちの一覧に残っている ${back.stale.length} 件（行を消す）: ${back.stale.join(', ')}`);
if (CHECK && back.invalid.length) console.error(`[wire-note-paid-cta] FAIL: 承認待ちの一覧に noteId・理由・確認の条件の欠けか重複がある ${back.invalid.length} 行`);
if (CHECK && (changed.length || stats.noBoundary.length || back.fresh.length || back.stale.length || back.invalid.length)) process.exit(1);
