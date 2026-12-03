#!/usr/bin/env node
// note 記事ハッシュタグの個数ゲート。
//
// ルール:
//   note 記事の hashtags ファイル（<article dir>/hashtags.txt および型別 hashtags-<type>.txt）は
//   タグ 20 個以上を必須とする。下回るものは赤落ち。
//   note の上限（NOTE_TAG_CAP＝30・2026-12-03 に 99 から下がった）を超えるものは、staged（新しく書いた・直した原稿）だけ赤落ち。
//   上限を超えた原稿は公開も更新も保存されない（画面に何も出ない）。上限前に 90〜99 個で書いた既存の原稿は全量では数だけ出す。
//   note のタグ欄が受け付けない文字（- . /）を含むタグも赤落ち（入力できずライブと永久にずれる・2026-09-23）。
//
// 背景: note のハッシュタグは記事の発見性（タグ面の露出・関連記事表示）を左右する。
//   1 タグ = 1 行・`#` 接頭辞・空行は無視。note-publish.mjs が公開時にこのファイルを読み込む
//   （tagsCandidates = hashtags-<type>.txt → hashtags.txt）。
//
// 使い方:
//   node scripts/checks/check-note-hashtags.mjs            # content/note 配下の全 hashtags を検査（CI 用・exit 1）
//   node scripts/checks/check-note-hashtags.mjs --staged   # git staged の hashtags のみ（pre-commit 用・exit 1）
//   node scripts/checks/check-note-hashtags.mjs --all      # 全件を数の昇順で一覧（バーンダウン進捗・exit 0）
// 20 未満が 1 件でもあれば exit 1。--staged は上限超えも exit 1（--all は集計のみで exit 0）。

import { readFileSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { isEnterableTag, NOTE_TAG_CAP, NOTE_TAG_MIN } from '../lib/note-tag-plan.mjs';
import { REPO_ROOT, NOTE_CONTENT_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { runBody, isCliEntry, runAsCli } from '../lib/cli-run.mjs';

// in-process でも呼べるよう run() に包んである（DN-0688・pre-commit-dispatch が import して呼ぶ）。
// process.argv / process.exit / process.exitCode は runBody が渡す __argv / __exit / __status への読み替え。
// 本文は字下げしていない（複数行の文字列を壊さないため）。CLI として起動したときの引数・出力・終了コードは従来と同じ。
export async function run({ argv = process.argv.slice(2) } = {}) {
  return runBody(argv, import.meta.url, async ({ argv: __argv, exit: __exit, status: __status }) => {

const THRESHOLD = NOTE_TAG_MIN;
const ROOT_REL = relative(REPO_ROOT, ROOT).split('\\').join('/');
const STAGED = __argv.includes('--staged');
const ALL = __argv.includes('--all');

// content/note 配下からの相対パス（表示用）
const shown = (f) => relative(ROOT, f).split('\\').join('/');

// note のタグ欄に入力できないタグ（- . / を含む）。原稿では "_" に置き換える。
function unenterableTags(file) {
  return readFileSync(file, 'utf8').split(/\s+/).map((t) => t.replace(/^#/, '')).filter(Boolean).filter((t) => !isEnterableTag(t));
}

// タグ数 = 空行を除いた行数（1 行 1 タグ・# 接頭辞は問わない）。
function countTags(file) {
  return readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean).length;
}

let files;
if (STAGED) {
  let staged = [];
  try {
    // 日本語パス（content/note/技術士総監/...）は既定の core.quotepath で "\346..." に
    // エスケープされ startsWith('content/note/') が外れる＝staged 素通りになる。必ず無効化する。
    staged = execFileSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '--diff-filter=ACM'], {
      encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    staged = [];
  }
  files = staged.filter(
    (f) => f.startsWith(`${ROOT_REL}/`) && /(^|\/)hashtags(-[^/]+)?\.txt$/.test(f) && existsSync(join(REPO_ROOT, f)),
  ).map((f) => join(REPO_ROOT, f));
} else {
  files = listFiles(ROOT, { match: (_p, name) => /^hashtags(-[^/]+)?\.txt$/.test(name), allowMissing: true, followLinks: true });
}

const rows = files.map((f) => ({ f, n: countTags(f), bad: unenterableTags(f) }));
const under = rows.filter((r) => r.n < THRESHOLD).sort((a, b) => a.n - b.n);
const withBad = rows.filter((r) => r.bad.length);
const over = rows.filter((r) => r.n > NOTE_TAG_CAP);
const overBlocking = STAGED ? over : [];

const scope = STAGED ? 'staged ' : ALL ? '全 ' : '';

if (ALL) {
  console.log(`=== note hashtags タグ数一覧（${rows.length} 件・昇順）===`);
  for (const r of rows.sort((a, b) => a.n - b.n)) {
    const mark = r.n < THRESHOLD || r.n > NOTE_TAG_CAP ? '✗' : '✓';
    console.log(`  ${mark} ${String(r.n).padStart(3)}  ${shown(r.f)}`);
  }
  console.log(`\n${THRESHOLD} 未満: ${under.length} / 上限 ${NOTE_TAG_CAP} 超え: ${over.length} / ${rows.length}`);
  __exit(0);
}

// 検査ゼロを PASS と呼ばない: 全量実行のはずが 0 件なら走査ロジックの故障を疑う
// （2026-07-28、他4ゲートが「対象0件のまま緑」で事故を隠していた。--staged は 0 件が正常）。
if (!STAGED && rows.length === 0) {
  console.error('[check-note-hashtags] ✗ 検査対象が 0 件。走査ロジックの故障を疑う（正常時は 700 件超）。');
  console.error(`  確認: ${ROOT_REL} が存在するか／walk() のファイル名判定（hashtags*.txt）が壊れていないか。`);
  __exit(1);
}

if (withBad.length) {
  console.error(`[check-note-hashtags] ✗ note のタグ欄に入力できないタグ（- . / を含む）が ${withBad.length} 件（${scope}${rows.length} 件中）:`);
  for (const r of withBad) console.error(`     ${r.bad.join(' ')}  ${shown(r.f)}`);
  console.error('  "_" に置き換える（例: i-Construction → i_Construction・BIM/CIM → BIM_CIM・地方創生2.0 → 地方創生2_0）。');
}

if (overBlocking.length) {
  console.error(`[check-note-hashtags] ✗ note の上限 ${NOTE_TAG_CAP} 個を超えるタグが ${overBlocking.length} 件（${scope}${rows.length} 件中）。上限を超えると公開も更新も保存されない:`);
  for (const r of overBlocking) console.error(`     ${String(r.n).padStart(3)} / ${NOTE_TAG_CAP}  ${shown(r.f)}`);
}
if (!STAGED && over.length) console.log(`[check-note-hashtags] 上限 ${NOTE_TAG_CAP} 個を超える既存の原稿 ${over.length} 件（全量では止めない・直すときに減らす）`);

if (!under.length && !withBad.length && !overBlocking.length) {
  console.log(`[check-note-hashtags] ✓ ${scope}${rows.length} 件の hashtags は全て ${THRESHOLD} タグ以上・入力できない文字なし${STAGED ? `・上限 ${NOTE_TAG_CAP} 以内` : ''}`);
  __exit(0);
}
if (!under.length) __exit(1);

console.error(`[check-note-hashtags] ✗ ${THRESHOLD} タグ未満が ${under.length} 件（${scope}${rows.length} 件中）:`);
for (const r of under) {
  console.error(`     ${String(r.n).padStart(3)} / ${THRESHOLD}  ${shown(r.f)}`);
}
console.error(`\n  各 hashtags.txt は 1 行 1 タグ（# 接頭辞）。${THRESHOLD}〜${NOTE_TAG_CAP} 個にしてください。`);
__exit(1);
  });
}

if (isCliEntry(import.meta.url)) runAsCli(run);
