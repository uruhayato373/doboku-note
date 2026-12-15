#!/usr/bin/env node
/**
 * check-note-attachments.mjs
 * ---------------------------------------------------------------------------
 * 「PDF を配ると書いてある note 記事に、実際に PDF が添付されているか」を検査する。
 *
 * 2026-07-28 の事故: 1級土木 一次過去問PDF（¥1,980）が本文で「この記事の末尾に添付」と
 * 約束しているのに **note ライブに添付が無い**（購入しても PDF が手に入らない）状態で公開
 * されていた。同型が他2本。PDF 実体はビルド済みでローカルにあり、アップロードだけが漏れて
 * いた＝「公開」と「添付」が別工程で、後者を忘れても誰も落とさなかった。
 *
 * 2層に分ける（CI で見える範囲と、ログインしないと見えない範囲が違うため）:
 *   --source（既定・CI 可・ネットワーク不要）
 *       本文が PDF 配布を約束している記事に、添付すべき PDF 実体がディスク上にあるか。
 *       「約束したが PDF を作っていない／置き場がずれた」を落とす。
 *   --live（ローカル専用・要ログイン Playwright）
 *       添付すべき PDF がある記事の**ライブ**に、実際に添付リンクがその本数あるか。
 *       「作ったがアップロードしていない」を落とす＝今回の事故そのもの。
 *
 * なぜ --live を CI に載せないか: 有料エリア内の添付カードは**未ログインの HTML には出ない**
 * （2026-07-28 実測＝添付済み記事2本とも未ログイン HTML で出現0）。ただし**本数**は公開 API で取れる
 * （2026-09-23 実測: 有料 614 本は remained_file_num＝有料エリアの添付数が原稿の本数と全件一致、無料 1 本は
 * 公開本文にダウンロードリンクとして出る）。本数の欠落は土曜の収集の check-note-public-view（weekly-collect の note-public-view 段）が見る。
 * どのファイルが付いているか（名前・中身）は引き続きこの --live（要ログイン）でしか確かめられない。
 *
 * 使い方:
 *   node scripts/checks/check-note-attachments.mjs                 # source 層（CI）
 *   node scripts/checks/check-note-attachments.mjs --live          # live 層（要ログイン・575 本で 20〜35 分）
 *   node scripts/checks/check-note-attachments.mjs --live --api-first # 公開 API で本数が充足するものを先に確認・限定/不足/読取不能だけ著者画面
 *   node scripts/checks/check-note-attachments.mjs --live --only n155093f42183,na84b001e827e
 *   node scripts/checks/check-note-attachments.mjs --json
 * ---------------------------------------------------------------------------
 */
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { PDF_PROMISE_RE } from '../lib/note-frontmatter.mjs';
import { attachmentNeedsReview, expectedPdfs, frontmatterValue, articleNoteId, classifyAttachmentTargets, needsConfirm, walkArticles, publicAttachmentCount } from '../lib/note-attachments.mjs';
import { NOTE_BASE } from '../lib/site-identity.mjs';
import { fetchFailDominant } from '../lib/inconclusive-gate.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { runBody, isCliEntry, runAsCli } from '../lib/cli-run.mjs';

// in-process でも呼べるよう run() に包んである（DN-0688・pre-commit-dispatch が import して呼ぶ）。
// process.argv / process.exit / process.exitCode は runBody が渡す __argv / __exit / __status への読み替え。
// 本文は字下げしていない（複数行の文字列を壊さないため）。CLI として起動したときの引数・出力・終了コードは従来と同じ。
export async function run({ argv = process.argv.slice(2) } = {}) {
  return runBody(argv, import.meta.url, async ({ argv: __argv, exit: __exit, status: __status }) => {

const BASE = join(ROOT, 'content/note');

// 期待値の算出（記事 dir の PDF ∪ 退避台帳、型別 article の割り当て）は保存を伴う編集経路と
// 共有する。単一真実源は scripts/lib/note-attachments.mjs（DN-0177 で切り出し）。
const ALLOW_PATH = join(ROOT, '.claude/config/note-attachments-allow.json');

const argv = __argv.slice(2);
const LIVE = argv.includes('--live');
const API_FIRST = argv.includes('--api-first');
const STAGED = argv.includes('--staged');
const JSON_OUT = argv.includes('--json');
const ONLY = (() => { const i = argv.indexOf('--only'); return i >= 0 ? new Set(argv[i + 1].split(',').map((s) => s.trim())) : null; })();

// 本文が「PDF を配る」と約束している signature。prose 側の網。
// 単一真実源は scripts/lib/note-frontmatter.mjs の PDF_PROMISE_RE（DN-0147 で移設・
// note-sync-plan（parseNoteArticle）の pdfPromise 判定と同じ正規表現を共有する）。

const allow = existsSync(ALLOW_PATH) ? JSON.parse(readFileSync(ALLOW_PATH, 'utf8')) : { entries: [] };
const allowMap = new Map((allow.entries || []).map((e) => [e.noteId, e]));


// --staged: 今回コミットする article*.md だけを見る（pre-commit 用・全量は CI）
let stagedSet = null;
if (STAGED) {
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '--diff-filter=ACMR'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  stagedSet = new Set(out.split(/\r?\n/).filter((p) => /^content\/note\/.*\/article(-[^/]+)?\.md$/.test(p)));
}

const targets = [];
for (const file of walkArticles(BASE)) {
  if (stagedSet && !stagedSet.has(relative(ROOT, file).replace(/\\/g, '/'))) continue;
  const raw = readFileSync(file, 'utf8');
  const noteId = articleNoteId(raw);                       // noteId 欠落でも noteUrl から引く（DN-0518）
  if (!noteId) continue;                                   // 未公開はスキップ
  const noteStatus = frontmatterValue(raw, 'noteStatus');
  if (noteStatus && noteStatus !== 'published') continue;
  if (ONLY && !ONLY.has(noteId)) continue;
  const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---/, '');
  targets.push({
    file: relative(ROOT, file).replace(/\\/g, '/'),
    noteId,
    title: (body.split(/\r?\n/).find((l) => l.startsWith('# ')) || '').slice(2, 54),
    promises: PDF_PROMISE_RE.test(body),
    expected: expectedPdfs(file, { root: ROOT }).map((p) => relative(ROOT, p).replace(/\\/g, '/')),
    allow: allowMap.get(noteId) || null,
  });
}

// ============================ source 層 ============================
if (!LIVE) {
  const { promisedNoPdf: violations } = classifyAttachmentTargets(targets);
  const withPdf = targets.filter((t) => t.expected.length > 0);
    // 逆向きの取りこぼし（非ゲート surfacer）: PDF は作ってあるのに本文が一言も触れていない。
    // 2026-07-31 実測で総監模範論文 93 本がこの状態だった（添付はされていたが本文に案内が無く、
    // 読者には「PDF が付く」ことが伝わっていない＝作った資産が売り物として見えていない）。
    const silent = targets.filter((t) => t.expected.length > 0 && !t.promises);
  if (JSON_OUT) {
    console.log(JSON.stringify({ mode: 'source', inspected: targets.length, withPdf: withPdf.length, violations, silent: silent.map((t) => ({ noteId: t.noteId, title: t.title, file: t.file, pdfs: t.expected })) }, null, 2));
  } else {
    console.log(`[check-note-attachments${STAGED ? ' --staged' : ' --source'}] 実検査 ${targets.length} 件（公開済み・noteId 付き）`);
    console.log(`  PDF 配布を約束: ${targets.filter((t) => t.promises).length} 件 / 添付すべき PDF 実体あり: ${withPdf.length} 件 / allowlist: ${allowMap.size} 件`);
    if (violations.length) {
      console.error(`\n✗ 約束しているのに PDF 実体が見つからない: ${violations.length} 件`);
      for (const v of violations) console.error(`  ${v.noteId}  ${v.title}\n      ${v.file}`);
      console.error('\n  → PDF を生成して記事 dir（または <dir>/pdf/）へ置くか、正当な例外なら .claude/config/note-attachments-allow.json に理由付きで登録する');
    } else {
      console.log('\n✓ 約束と PDF 実体の不一致なし');
    }
    if (silent.length) {
      const byMag = {};
      for (const s of silent) {
        const k = (s.file.match(/magazines\/([^/]+)/) || [, s.file.split('/').slice(1, 3).join('/')])[1];
        byMag[k] = (byMag[k] || 0) + 1;
      }
      console.log(`\n△ PDF 実体はあるが本文で案内していない: ${silent.length} 件（非ゲート・訴求もれの候補）`);
      Object.entries(byMag).sort((a, b) => b[1] - a[1]).slice(0, 12)
        .forEach(([k, v]) => console.log(`    ${String(v).padStart(4)} ${k}`));
      console.log('    → 本文に「## 印刷用PDF」節を足すと購入判断の材料になる（節の文面は建設部門 200 本が既存例）');
    }
    console.log(`\n  ライブに実際に添付されているかは CI では見えない（有料エリアの添付カードは未ログイン HTML に出ない）。`);
    console.log(`  ローカルで: node scripts/checks/check-note-attachments.mjs --live`);
  }
  // 検査ゼロで PASS を返さない（--staged は「note 記事を触っていない」が正常なので除く）
  if (!STAGED && targets.length === 0) { console.error('✗ 検査対象0件＝走査が壊れている疑い（検査不成立）'); __exit(1); }
  __exit(violations.length ? 1 : 0);
}

// ============================ live 層 ============================
// live 層の対象は「ローカルに PDF 実体がある記事」。ただし **本文が配布を約束しているか**で
// 重大度が全く違うので、ここで分けておく（2026-08-11 是正）:
//   promises=true  → 約束したのに届かない＝**購入者が受け取れない**（緊急・無条件で直す）
//   promises=false → PDF は作ってあるが本文は触れていない。会員特典など「閲覧のみで所有は
//                    渡さない」方針の記事が該当し、添付しないのが正しい場合がある（要方針判断）
// 両者を同じ「不足 N 件」に混ぜると、緊急分が方針分に埋没して誰も見なくなる。
// 実際 2026-08-03 の実査は「不足 192 件」と出したまま4日放置され、その中に居た
// 建設部門 7 本（約束あり）は購入者からの指摘で初めて発覚した。
const { need, promisedNoPdf } = classifyAttachmentTargets(targets);
// 約束したのに PDF 実体が無い記事は、ライブを測るまでもなく「未添付」。件数に必ず含める。
console.log(`[live] 検査対象 ${targets.length} 件 / 添付すべき PDF あり ${need.length} 件 / 約束ありで PDF 実体なし ${promisedNoPdf.length} 件`);
if (promisedNoPdf.length) {
  console.error(`\n✗ 本文で約束しているのに PDF 実体が無い（購入者が受け取れない）: ${promisedNoPdf.length} 件`);
  for (const v of promisedNoPdf) console.error(`  ${v.noteId}  ${v.title}\n      ${v.file}`);
}
if (need.length === 0 && promisedNoPdf.length === 0) { console.error('✗ 検査対象0件＝走査が壊れている疑い（検査不成立）'); __exit(1); }

// 公開 API で同じ本数を測れる記事を先に確定する。限定・不足・取得不能だけ著者画面へ回す。
// 全件をブラウザで開いて 75 分の CI 上限を越え、結果自体が残らないことを防ぐ。
const apiSatisfied = new Map();
const apiMeasurements = [];
if (API_FIRST) {
  const { fetchNoteData } = await import('../lib/note-live-check.mjs');
  console.log(`[check-note-attachments --api-first] 公開 API ${need.length} 件を先に実測`);
  for (const [i, t] of need.entries()) {
    const { data, error } = await fetchNoteData(t.noteId);
    const live = publicAttachmentCount(data, t.noteId);
    const want = t.allow?.expected ?? t.expected.length;
    apiMeasurements.push({ noteId: t.noteId, live, want, ...(error ? { error } : {}) });
    if (live !== null && live >= want) apiSatisfied.set(t.noteId, live);
    if ((i + 1) % 100 === 0) console.log(`  API ${i + 1}/${need.length}（充足 ${apiSatisfied.size}）`);
  }
}
const browserTargets = need.length - apiSatisfied.size;

// note-browser.mjs は playwright を静的 import するため、--source（CI）経路を
// 依存なしに保つ元設計（動的 import）をそのまま踏襲する（playwright は devDependency）。
const { launchNoteContext, assertAccountGate, sleep } = await import('../lib/note-browser.mjs');

const ctx = browserTargets ? await launchNoteContext({ viewport: { width: 1280, height: 900 } }) : null;
const page = ctx ? ctx.pages()[0] || (await ctx.newPage()) : null;
if (page) await page.goto('https://note.com/settings/account', { waitUntil: 'domcontentloaded' });
// 20 分の走査を 1 回 1.5 秒の判定で中断していた（2026-09-07 実測＝実際は authenticated なのに
// ABORT）。note-browser の既定（10 回 x 2 秒）へ戻す。ここでの待ちは走査全体から見れば無視できる。
const gate = page ? await assertAccountGate(page, { url: null }) : { ok: true };
if (!gate.ok) {
  console.error('✗ ABORT: note にログインしていない（npm run note-edit-session で1回ログインする）');
  await ctx.close(); __exit(2);
}
console.log(`[check-note-attachments --live] 対象 ${need.length} 件（公開 API で充足 ${apiSatisfied.size}・著者画面で確認 ${browserTargets}）\n`);

// 添付カードの描画は記事の重さとプロキシで揺れる。全件走査は短い待ちで流し、**不足と出た記事だけ**を
// 単独条件で実測し直してから確定させる（2026-09-05 n845a47ddaa83・2026-09-06 nc6c8bb7fb7d3 は
// `--only` の単独実測なら充足なのに、全件走査だけ live=0 と報告した＝取り逃し）。
// 待ちを一律に伸ばすと 575 本で数十分伸びるので、代償は「不足と出た件数」にだけ払う。
const ATTACH_SEL = 'a[href*="api/v2/attachments/download"]';
// JST 基準。UTC だと JST 09:00 前の実測が前日付になり、note-attach-batch の鮮度判定が
// 常に「1日古い」と誤警告する。
const JST_TODAY = todayJst();
const SETTLE_MS = Number(process.env.NOTE_ATTACH_SETTLE_MS || 2500);
const CONFIRM_SETTLE_MS = Number(process.env.NOTE_ATTACH_CONFIRM_SETTLE_MS || 8000);
const CONFIRM_WAIT_MS = Number(process.env.NOTE_ATTACH_CONFIRM_WAIT_MS || 15000);

/** 1記事の添付リンク数を実測する。取得できなければ null（0 と区別する）。 */
async function measureLive(noteId, { settleMs, scrollPasses, waitForAttachmentMs }) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await page.goto(`${NOTE_BASE}/n/${noteId}`, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await sleep(settleMs);
      for (let p = 1; p <= scrollPasses; p++) {
        await page.evaluate((n) => window.scrollTo(0, (document.body.scrollHeight * n) / 3), p);
        await sleep(Math.round(settleMs / 2));
      }
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      if (waitForAttachmentMs) await page.waitForSelector(ATTACH_SEL, { timeout: waitForAttachmentMs }).catch(() => {});
      await sleep(1500);
      return await page.evaluate((sel) => document.querySelectorAll(sel).length, ATTACH_SEL);
    } catch { await sleep(3000); }
  }
  return null;
}

const short = []; const fetchFail = []; const provisional = []; const recovered = []; let ok = 0;
for (const [i, t] of need.entries()) {
  const want = t.allow?.expected ?? t.expected.length;
  const live = apiSatisfied.get(t.noteId) ?? await measureLive(t.noteId, { settleMs: SETTLE_MS, scrollPasses: 1, waitForAttachmentMs: 0 });
  if (live === null) { fetchFail.push(t); console.log(`  [${i + 1}/${need.length}] FETCH_ERR ${t.noteId}`); continue; }
  if (needsConfirm({ live, want })) {
    provisional.push({ ...t, live, want });
    console.log(`  [${i + 1}/${need.length}] △ live=${live}/期待${want} 暫定不足→後で単独再実測  ${t.noteId}`);
    continue;
  }
  ok++; if ((i + 1) % 20 === 0) console.log(`  [${i + 1}/${need.length}] …OK ${ok}`);
}

// 確定パス（スナップショットへ書く前にここを通す）
if (provisional.length) {
  console.log(`\n[confirm] 暫定不足 ${provisional.length} 件を単独条件で再実測（settle ${CONFIRM_SETTLE_MS}ms）`);
  for (const [i, t] of provisional.entries()) {
    const live = await measureLive(t.noteId, { settleMs: CONFIRM_SETTLE_MS, scrollPasses: 3, waitForAttachmentMs: CONFIRM_WAIT_MS });
    if (live === null) { fetchFail.push(t); console.log(`  [${i + 1}/${provisional.length}] FETCH_ERR ${t.noteId}`); continue; }
    if (live >= t.want) {
      recovered.push({ noteId: t.noteId, at: JST_TODAY, scanLive: t.live, confirmLive: live, want: t.want });
      ok++;
      console.log(`  [${i + 1}/${provisional.length}] ✓ 再実測で充足 live=${live}/期待${t.want}（全件走査の取り逃し）  ${t.noteId}`);
      continue;
    }
    short.push({ ...t, live });
    console.log(`  [${i + 1}/${provisional.length}] ✗ 確定不足 live=${live}/期待${t.want}  ${t.noteId}  ${t.title}`);
  }
}
if (ctx) await ctx.close();

const inspected = need.length - fetchFail.length;
const shortPromised = short.filter((s) => s.promises);
const shortSilent = short.filter((s) => !s.promises);
console.log(`\n実検査 ${inspected} 件（対象 ${need.length}・取得失敗 ${fetchFail.length}）: 充足 ${ok} / 不足 ${short.length}`);
console.log(`  暫定不足 ${provisional.length} → 再実測で解消 ${recovered.length} / 確定不足 ${short.length}（解消分は全件走査の取り逃し＝偽陰性）`);
console.log(`  内訳: **本文で約束した添付が期待数未満 ${shortPromised.length} 件（優先確認）** / 本文で触れず期待数未満 ${shortSilent.length} 件（方針判断）`);

// 復旧は note の 1日100アップロード上限で複数日に分かれる。別日・別PCから再開できるよう
// 欠落リストを state に残す（.tmp は git 管理外で、過去の添付 done-log はこれで失われている）。
if (!ONLY) {
  const { writeFileSync, mkdirSync } = await import('node:fs');
  const outPath = join(ROOT, datasetPath('state.note-attachments-missing'));
  mkdirSync(dirname(outPath), { recursive: true });
  // 既存を丸ごと置き換えると、人が手で足した注記（過去の偽陰性の根拠など）が黙って消える。
  // 計算した項目だけを上書きし、知らないキーはそのまま残す。
  const prev = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : {};
  writeFileSync(outPath, JSON.stringify({
    ...prev,
    measuredAt: JST_TODAY,
    inspected, target: need.length, fetchFail: fetchFail.length, satisfied: ok,
    measurement: { method: API_FIRST ? 'public-api-with-author-fallback' : 'author-browser', apiSatisfied: apiSatisfied.size, browserTargets, browserInspected: browserTargets - fetchFail.length, apiMeasurements },
    // 全件走査で不足と出たが単独再実測で充足した記事＝走査側の取りこぼし。偽陰性の履歴を残す。
    recoveredInConfirm: recovered,
    missingPromised: shortPromised.map((s) => ({ noteId: s.noteId, title: s.title, live: s.live, want: s.want, pdfs: s.expected })),
    missingSilent: shortSilent.map((s) => ({ noteId: s.noteId, title: s.title, live: s.live, want: s.want, pdfs: s.expected })),
    missing: short.map((s) => ({ noteId: s.noteId, title: s.title, live: s.live, want: s.want, pdfs: s.expected, promises: !!s.promises })),
  }, null, 2) + '\n');
  console.log(`\n欠落リスト: ${datasetPath('state.note-attachments-missing')}（${short.length} 件）`);
}
if (short.length) {
  console.error('\n✗ 公開ページの添付が期待数に届いていない:');
  for (const s of short) {
    console.error(`  ${s.noteId}  live=${s.live}/期待${s.want}  ${s.title}`);
    if (attachmentNeedsReview({ live: s.live, want: s.want, pdfs: s.expected })) {
      console.error('      要照合。既存添付、配布台帳と各PDFの版を確認するまで追加しない');
      continue;
    }
    for (const p of s.expected) console.error(`      node scripts/note/note-attach-file.mjs --note ${s.noteId} --file "${p}" --commit`);
  }
  // 最後の行は土曜の収集の段の理由（commandFailureReason は末尾 1 行を拾う）。修復コマンドの 1 行が「添付が exit 1」と読まれた（DN-1268）ので、件数の要約で終える
  console.error(`\n✗ 添付が期待数未満 ${short.length} 件（本文で約束 ${short.filter((s) => s.promises).length} 件）。PDFのある作業ツリーで node scripts/note/note-attach-batch.mjs を実行し要照合の記事を確認`);
}
if (fetchFailDominant(fetchFail.length, need.length)) { console.error('\n✗ 取得失敗が支配的＝検査不成立'); __exit(1); }
__exit(short.length || promisedNoPdf.length ? 1 : 0);
  });
}

if (isCliEntry(import.meta.url)) runAsCli(run);
