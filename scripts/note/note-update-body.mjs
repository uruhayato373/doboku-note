#!/usr/bin/env node
// npm run note-update-body -- --sync --list <file> --commit — 記事単位の同期。記事ごとに未反映の部品（本文・カバー・タグ）だけを 1 回のエディタ操作で反映し「更新する」は 1 回。本文を触らない記事は有料境界・試し読みラインを動かさない。配布 PDF は貼り直す（手元に無ければ本文を触らず止まる）。止まっている記事（中断・会員特典の公開範囲未指定など）は飛ばす。部品を明示するなら `--parts cover,tags`。会員特典マガジン内の無料記事は frontmatter `memberTrial: bottom|lock` で公開範囲を決める。

/**
 * note-update-body.mjs
 * ---------------------------------------------------------------------------
 * 既公開 note 記事を**記事単位で 1 回だけ更新する** Playwright アップデータ（本文の全文置換・カバー・ハッシュタグ）。
 * note-publish.mjs（新規作成→公開）と対で、「差し替え→更新する」を担う。
 *
 * --sync（推奨・Mac の週次 note-sync-routine が使う）: 記事ごとの反映計画（scripts/lib/note-sync-plan.mjs）から
 *   未反映の部品（本文・カバー・タグ）だけを 1 回のエディタ操作で反映し、「更新する」は 1 回だけ押す。
 *   本文を触らない記事は有料境界・試し読みラインを動かさない。反映した部品は API で確かめてから台帳へ記録する。
 *   PDF 添付は --reattach-pdf と同じく貼り直す。止まっている記事（中断・会員特典の公開範囲未指定など）は飛ばす。
 *
 * 前提: frontmatter に noteId が設定済み（公開済み記事のみ対象）。
 *
 * 使い方:
 *   node scripts/note/note-update-body.mjs --article <article.md path>            # dry-run（既定・安全）
 *   node scripts/note/note-update-body.mjs --article <article.md path> --commit   # 実ライブ反映（公開に進む→更新する）
 *   node scripts/note/note-update-body.mjs --article <article.md path> --pause    # 本文差替まで自動→タイトル変更＋更新確定を手動
 *   node scripts/note/note-update-body.mjs --list <list.txt> --commit             # 複数記事を一括ライブ反映
 *   node scripts/note/note-update-body.mjs --sync --list <list.txt> --commit      # 記事単位の同期（本文・カバー・タグの未反映分だけ）
 *   node scripts/note/note-update-body.mjs --parts cover,tags --article <path> --commit  # 部品を明示（計画を見ずに反映）
 *   node scripts/note/note-update-body.mjs --parts title --article <path> --commit        # 題名だけ（本文を触らず frontmatter の title を反映）
 *   npm 経由: npm run note-update-body -- --article <path> [--commit|--pause]
 *
 * 追加オプション:
 *   --probe "<文字列>"        paste 成功検証に使う必須文字列（単一記事時のみ。省略時は本文から自動導出）
 *   --keep-boundary           有料記事: 既存の有料境界を動かさず保持して更新（試験問題 H2 が無い記事用）
 *   --boundary-h2 "<regex>"   有料境界の基準にする H2 先頭一致パターン（既定 = frontmatter paidBoundary → 試験問題|予想問題）
 *   --images-only             全文置換せず、SoT の各画像を既存本文のアンカー直後に追加挿入するのみ
 *                             （PDF 添付カード・有料境界・本文を触らない＝有料PDF記事の画像欠落修復用）
 *   --img-lenient             本文画像アップロードが一部失敗しても中断せず続行（既定は保存せず ABORT）
 *   --allow-missing-images    ローカルの画像ファイルが無い行を本文から除去して続行（既定は保存せず中断）
 *   --trial-line-bottom       メンバーシップ特典マガジンの無料記事: 試し読みラインを末尾直前に置き、ほぼ全文を誰でも読める状態にする
 *   --keep-member-lock        同上: ラインを引かず全文の会員限定を保つ（意図して全文ロックしている記事用）。
 *                             無料記事で試し読み画面が出たとき、どちらも無ければ保存せず中断する（2026-09-23〜）
 *   --reattach-pdf            全文置換で消える PDF 添付を、同じセッションで貼り直す（保存前に復元＋実体確認）。
 *                             ローカルに実ファイルが揃わなければ本文を触らず中断する
 *   --max-consecutive-fail N  --list バッチで N 本連続失敗したら残りを実行せず中断（既定 3）
 *   --article-timeout-min N   1 記事の上限（分・既定 12）。超えたら中断として記録し、残りを流さない（DN-1313）
 *   --attach-daily-limit N    添付アップロードの日次上限（既定 90）。本文変更前に止め、残りを翌日以降へ保留する
 *   exit: 0 完了 / 1 失敗 / 2 account 不一致 / 3 添付日次上限で保留
 *
 * 本文画像: SoT の `![alt](img/xxx.png)` は除去せず、paste 後に「＋」メニュー→画像アップロードで
 *   live に反映する（lib/note-images.mjs）。トークン残存/挿入失敗時は保存せず中断する。
 *
 * 処理:
 *   1. account ゲート（dobokunote 確認）
 *   2. editor.note.com/notes/{noteId}/edit へ遷移
 *   3. 本文置換 = 全選択(macOS=Meta+A / それ以外=Ctrl+A) → Delete でエディタを空に → ClipboardEvent paste
 *      （空エディタへの paste は成功する＝note-publish.mjs の /new 空エディタと同条件）
 *      ※ macOS で Ctrl+A は行頭移動(emacs binding)で全選択にならず空化に失敗→本文二重化するため Meta+A 必須。
 *      paste 直後に probe 文字列が contenteditable.innerText に入ったか検証。
 *      無ければ保存せず中断（無音失敗による空更新事故を防止）。
 *   4. URL 行のリンクカード化（lib/note-cardify.mjs 共有実装。URL見出し化レース根治・保存前ゲート＋公開後 API assert 付き）
 *   4.5 目次ブロック再挿入（H2>=3・最初のh2直前・--no-toc で抑止）。全文置換で目次が消えるため note-publish と同手順で再挿入。
 *   5. ライブ反映:
 *        --commit なし = dry-run（スクショのみ・更新しない）
 *        --commit あり = （title あれば差替）→ 公開に進む →（有料なら境界保持/再設定）→ 更新する → 通知「いいえ」
 *        --pause あり = 本文差替＋カード化＋目次まで自動 → 反映直前で停止。タイトル変更と「更新する」確定を
 *                       手動で行う（ブラウザ close で終了）。無料記事＋タイトル変更が要るケース（もくじ）向け。
 *        ※ 無料記事の --commit 自動確定は publishLive の「更新する」ボタン検出が未検証（既知の残課題）→ --pause 推奨。
 *
 * なぜ「下書き保存」だけでは反映されないか:
 *   公開済み記事の autosave 下書きは browser close で破棄され、再オープンで公開版がロードされる。
 *   ＝ライブには一切反映されない。同一セッション内で「更新する」まで到達して初めて反映される。
 *
 * 注意: --sync / --parts なしの従来モードは本文だけ（カバー・タグは変えない）。タイトルは frontmatter に title があれば差し替える（--no-title で抑止）。
 * 会員特典マガジン内の無料記事は frontmatter の memberTrial（bottom＝ラインを末尾直前に置く / lock＝全文会員限定のまま）で
 * 公開範囲を記事ごとに決める（--trial-line-bottom / --keep-member-lock の記事単位版・--article の単発でも読む）。
 * memberTrial を書いた記事で試し読みの画面が見つからなければ、「更新する」を押さずに中断する（DN-1309・2026-11-27）。
 * [5g] は見える文の差に加えて、公開範囲のリンク先（href）の差でも反映を確かめる。公開 API の更新日時はリンクだけの変更では動かない。
 * 実行はローカル（note ログイン済みプロファイルのある Windows/Mac）限定。会社 PC で可（channel:'chrome'）。
 * ---------------------------------------------------------------------------
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { recordPublishedHash, recordPublishedMetaHash, recordPublishedAssetHash, recordPublishedTagHash, recordPublishedTitleHash } from '../lib/note-republish-hash.mjs';
import { replaceCoverInEditor } from '../lib/note-editor-cover.mjs';
import { applyTagsOnSettings, readNoteAsAuthor } from '../lib/note-tag-editor.mjs';
import { planTagSync, verifyTagSync } from '../lib/note-tag-plan.mjs';
import { buildSyncPlan, SAFE_ABORTS } from '../lib/note-sync-plan.mjs';
import { loadNoteCoverInventory } from '../lib/note-cover-inventory.mjs';
import { renderNoteCharacterCover } from '../lib/note-character-cover.mjs';
import { designVersions, readLedger, recordCover, sameImage, writeLedger } from '../lib/note-cover-live.mjs';
import { cardifyBareUrls, repairUrlHeadings, listUrlHeadingsInEditor } from '../lib/note-cardify.mjs';
import { extractBodyImages, insertImagesAtPlaceholders, insertImagesAfterAnchors, countEditorImages, settleAbortReason } from '../lib/note-images.mjs';
import { assertLiveBody, expectedFreePreviewMin, extractSourceUrls, formatLiveIssues, fetchNoteBody, fetchNoteData, liveBodyText, visibleProbeLines, pickUpdateProbes, visibleHrefs, pickUpdateHrefs, updateVerdict } from '../lib/note-live-check.mjs';
import { publishLive, resolveMemberTrial } from '../lib/note-live-publish.mjs';
import { attachFileInEditor, listAttachedFiles, resolveLocalFiles } from '../lib/note-attach.mjs';
import { deliveryCopy, deliveryProblem } from '../lib/note-delivery-copy.mjs';
import { clearAttachmentLoss, expectedPdfs, isDraftOnlyLoss, publicAttachmentCount } from '../lib/note-attachments.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { launchNoteContext } from '../lib/note-browser.mjs';
import { stripHtmlComments } from '../lib/strip-markup.mjs';
import { escapeRegExp } from '../lib/regexp-escape.mjs';
import { sleep } from '../lib/sleep.mjs';

const sha256File = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

const argv = process.argv.slice(2);
const getArg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const ARTICLE_ARG = getArg('--article');
const LIST_ARG = getArg('--list');
const PROBE_ARG = getArg('--probe');             // 単一記事時の明示 probe（省略時は自動導出）
const COMMIT = argv.includes('--commit');         // 実ライブ反映（既定は dry-run）
const PAUSE = argv.includes('--pause');           // 反映直前で停止＝タイトル変更＋更新確定を手動に委ねる
const KEEP_BOUNDARY = argv.includes('--keep-boundary'); // 有料: 境界を動かさず保持
const BOUNDARY_ARG = getArg('--boundary-h2');      // 明示指定は frontmatter paidBoundary より優先
const IMAGES_ONLY = argv.includes('--images-only'); // 全文置換せず画像だけ追加（PDF添付カード保護）
const IMG_LENIENT = argv.includes('--img-lenient'); // 画像挿入 failed でも続行（既定は ABORT）
// ローカル画像ファイルが無い行を除去して続行する（既定は保存せず中断）。2026-09-23 の画像消失事故の再発防止。
const ALLOW_MISSING_IMAGES = argv.includes('--allow-missing-images');
// 全文置換は本文内の PDF 添付カードも消す。既定では添付を検出したら中断する（--allow-attachment-loss で明示解除）。
// 2026-07-28: 建設部門の送客リンク是正で 196 本を全文置換し、6/16 に添付した PDF カードを消してしまった。
const ALLOW_ATTACH_LOSS = argv.includes('--allow-attachment-loss');
// --list バッチの連続失敗ストッパー。1本の失敗は個別事情でも、続けて落ちるのは
// note 側の UI 変更・ログイン切れ・レート制限など**系統的な原因**で、走らせ続けると
// 壊れた更新を量産する（2026-07-31 に有料2本の無料プレビューを壊した反省）。
// 既定 3 連続で中断。走り切らせたいときだけ明示的に緩める。
const MAX_CONSEC_FAIL = Number(getArg('--max-consecutive-fail') || 3);
// 1 記事あたりの上限（分）。画像 10 枚の記事でも通常 6 分ほどで終わる（DN-1313）。
const ARTICLE_TIMEOUT_MS = Number(getArg('--article-timeout-min') || 12) * 60000;
// 全文置換で消える PDF 添付を、同じセッションで貼り直す。ローカルに実ファイルが揃っている
// ときだけ有効で、1つでも解決できなければ本文を触らず中断する（消して戻せない状態を作らない）。
const REATTACH_PDF = argv.includes('--reattach-pdf') || argv.includes('--sync');
// note のファイルアップロードは **1 日 100 件が上限**（超えると以降が全て「カード未検出」で
// 失敗する）。note-attach-batch.mjs が既に done-log で管理していた既知の制約を、
// --reattach-pdf も共有する。2026-07-31 にこれを引き継がなかったため上限に達し、
// 添付復元の失敗 → 再実行 → PDF 消失という事故を起こした。
const ATTACH_DONE_LOG = join(ROOT, '.claude/state/note-attach-done.json');
const ATTACH_DAILY_LIMIT = Number(getArg('--attach-daily-limit') || 90); // 上限 100 に対し余裕を持たせる
function attachedTodayCount() {
  try {
    const j = JSON.parse(readFileSync(ATTACH_DONE_LOG, 'utf8'));
    const today = todayJst();
    return (j.attached || []).filter((a) => a.at === today).length;
  } catch { return 0; }
}
// 中断ログ。note のエディタは「保存しない」で抜けても**全文置換＋添付削除の状態を保持する**。
// その記事を確かめずに再実行すると、汚れた状態（添付0など）を正として上書きしてしまう
// （2026-07-31 の PDF 消失はこれ）。中断した記事は次回スキップし、人の確認を挟ませる。
const ABORTED_LOG = join(ROOT, '.claude/state/note-update-aborted.json');
/**
 * 直近の中断理由。updateArticle は ~20 箇所で false を返すが、呼び出し側は理由を区別できず
 * 全部を汎用文字列で記録していた（2026-08-18 まで aborted 13 件が全て同じ理由に見えていた）。
 * **保存前に止まる中断（img-settle）と、保存途中で止まる中断（paywall/dirty 系）は危険度が違う**ので
 * 区別が要る。返り値の型を全面変更するのは外向きスクリプトとしてリスクが高いため、
 * **区別が必要な地点だけ**がここへ理由を書き、記事ごとに reset する。
 */
let abortReason = null;
const FORCE_RETRY = argv.includes('--force-retry');
function readAborted() {
  try { return JSON.parse(readFileSync(ABORTED_LOG, 'utf8')); } catch { return { aborted: [] }; }
}
function recordAbort(noteId, reason) {
  const j = readAborted();
  j.aborted = (j.aborted || []).filter((a) => a.noteId !== noteId);
  j.aborted.push({ noteId, reason: String(reason).slice(0, 120), at: new Date().toISOString().slice(0, 19) });
  try { writeFileSync(ABORTED_LOG, JSON.stringify(j, null, 2) + '\n'); } catch {}
}
function clearAbort(noteId) {
  const j = readAborted();
  const before = (j.aborted || []).length;
  j.aborted = (j.aborted || []).filter((a) => a.noteId !== noteId);
  if (j.aborted.length !== before) { try { writeFileSync(ABORTED_LOG, JSON.stringify(j, null, 2) + '\n'); } catch {} }
}
function abortedEntry(noteId) { return (readAborted().aborted || []).find((a) => a.noteId === noteId) || null; }

function recordAttach(noteId, pdfPath) {
  try {
    const j = existsSync(ATTACH_DONE_LOG) ? JSON.parse(readFileSync(ATTACH_DONE_LOG, 'utf8')) : { attached: [] };
    j.attached.push({ noteId, pdf: pdfPath, at: todayJst() });
    writeFileSync(ATTACH_DONE_LOG, JSON.stringify(j, null, 2) + '\n');
  } catch (e) { console.log('[attach-log] 記録失敗:', e.message); }
}
const TRIAL_LINE_BOTTOM = argv.includes('--trial-line-bottom'); // メンバーシップ試し読み: ラインを末尾直前に置き ほぼ全文を無料プレビュー化（入口LP復旧用）
// メンバーシップ試し読み: ラインを引かず全文の会員限定を保つ（合格ラボの「はじめに」・索引など、無料設定のまま
// 意図して全文ロックしている記事用）。2026-09-23 から、無料記事は --trial-line-bottom かこれを指定しないと
// 試し読み画面で中断する（指定なしで進むと、誰でも読めていた記事が全文会員限定になった）。
const KEEP_MEMBER_LOCK = argv.includes('--keep-member-lock');
// 記事単位の同期（本文・カバー・タグの未反映分だけを 1 回の更新で）。PDF 添付は貼り直す（--reattach-pdf と同じ）。
const SYNC = argv.includes('--sync');
const PARTS_ARG = getArg('--parts'); // body,cover,tags（計画を見ずに明示）
const VALID_PARTS = new Set(['body', 'cover', 'tags', 'title']);
if (PARTS_ARG && PARTS_ARG.split(',').some((x) => !VALID_PARTS.has(x))) { console.error('--parts は body,cover,tags,title の組み合わせ'); process.exit(1); }
if (SYNC && (IMAGES_ONLY || PAUSE)) { console.error('--sync は --images-only / --pause と併用できない'); process.exit(1); }

// 目次が「最初のh2より後」に入って直せなかった記事（バッチ末尾サマリで失敗として可視化する）
const tocProblems = [];

if (!ARTICLE_ARG && !LIST_ARG) { console.error('--article <path> or --list <file> required'); process.exit(1); }
// --pause はブラウザ close で待機を解除する（1記事=1セッション）。--list はループ内で close されると
// 後続記事が全滅するため併用不可。無料記事のタイトル変更＋更新確定を手動に委ねる用途（P4）。
if (PAUSE && LIST_ARG) { console.error('--pause は --article 単体でのみ使用可（--list 併用不可＝close で後続が全滅する）'); process.exit(1); }

mkdirSync(join(ROOT, '.tmp'), { recursive: true });

function loadArticles() {
  if (LIST_ARG) {
    const listPath = resolve(ROOT, LIST_ARG);
    return readFileSync(listPath, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));
  }
  return [ARTICLE_ARG];
}

function parseArticle(articlePath) {
  const abs = resolve(ROOT, articlePath);
  if (!existsSync(abs)) { throw new Error('not found: ' + abs); }
  const raw = readFileSync(abs, 'utf8').replace(/^﻿/, ''); // strip BOM
  const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const fmField = (k) => (fm.match(new RegExp('^' + k + ':\\s*(?:"(.*?)"|\'(.*?)\'|(.+?))\\s*$', 'm')) || []).slice(1).find(Boolean) || '';
  // noteId が無い公開記事が実在する（2026-07-31 実測: 再公開対象 179 本のうち 7 本。
  // 総監テキスト精読ガイドなど、writeback が noteUrl だけ書いた時代の記事）。noteUrl から
  // 導出できるのに throw していたため、バッチが 3 連続失敗で止まっていた。
  const noteId = fmField('noteId') || (fmField('noteUrl').match(/\/n\/([0-9a-z]+)/) || [])[1] || '';
  if (!noteId || !/^n[0-9a-f]{6,}$/.test(noteId)) { throw new Error('noteId missing or invalid（noteUrl からも導出不可）: ' + noteId); }
  const title = fmField('title'); // --pause 時にユーザーへ提示する新タイトル（本文には出さない）
  const notePricing = fmField('notePricing');
  const isPaid = notePricing === 'paid';
  const isMembership = notePricing === 'membership';
  // 有料境界の解決順（note-publish と統一）: --boundary-h2 明示 > frontmatter paidBoundary > 既定
  const boundary = BOUNDARY_ARG || fmField('paidBoundary') || '試験問題|予想問題';
  let body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '');
  // 前処理: コメント・H1行を除去（画像は除去せずトークン化して残す＝本文画像の live 反映）
  body = stripHtmlComments(body, { eatNewline: true }).trim().replace(/^#\s+.*(?:\r?\n)+/, '').trim();
  // 画像行 → トークン化。images[].anchor（直前非空・非画像行の正規化先頭30字）を付与（--images-only 用）。
  const dir = dirname(abs);
  const bodyLines = body.split('\n');
  const anchors = [];
  for (let i = 0; i < bodyLines.length; i++) {
    if (!/^\s*!\[[^\]]*\]\([^)]+\)\s*$/.test(bodyLines[i])) continue;
    let anchor = '';
    for (let j = i - 1; j >= 0; j--) {
      const s = bodyLines[j].trim();
      if (s && !/^!\[/.test(s) && !/^<!--/.test(s)) { anchor = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#>*_`]/g, '').replace(/\s+/g, '').slice(0, 30); break; }
    }
    anchors.push(anchor);
  }
  const { body: tokenBody, images, missing } = extractBodyImages(body, dir, { render: true });
  images.forEach((im, idx) => { im.anchor = anchors[idx] || ''; });
  // ローカルのファイルが無い画像行を黙って除去すると、ライブの本文から画像が消える。
  // 2026-09-23 に ops-write（CI）で再公開した 7 記事から著者バナーが消えた（CI の checkout には
  // git 管理外の画像が無い）。バナーは note-images の原本フォールバックで解決するようにしたので、
  // ここに残るのはそれ以外の本当に欠けた画像。黙って消さず、この記事は保存せず中断する。
  const localMissing = missing.filter((x) => x.includes('（ファイル無し'));
  if (localMissing.length && !ALLOW_MISSING_IMAGES) {
    throw new Error(
      `ローカルの画像ファイルが無い（${localMissing.length} 件）ため保存せず中断: ${localMissing.join(' / ')}`
      + ' → 画像を用意して再実行する。意図して本文から外すなら --allow-missing-images',
    );
  }
  if (missing.length) console.log(`[img] WARN 除去した画像行: ${missing.join(' / ')}`);
  // 有料記事は API 本文が paywall で切断されるため、live 検証の期待画像数は「境界より前の画像枚数」。
  let expectedImgs = images.length;
  if (isPaid) {
    const bre = new RegExp('^##\\s+(' + boundary.split('|').map(escapeRegExp).join('|') + ')');
    const bIdx = tokenBody.split('\n').findIndex((l) => bre.test(l.trim()));
    if (bIdx >= 0) expectedImgs = (tokenBody.split('\n').slice(0, bIdx).join('\n').match(/〔〔IMG:\d+〕〕/g) || []).length;
  }
  // 本文 H1（ライブ題名との突合に使う）。body からは :171 で剥がされるのでここで拾って渡す。
  const bodyH1 = (raw.match(/^#\s+(.+)$/m) || [])[1]?.trim() ?? '';
  const minFreeChars = isPaid ? expectedFreePreviewMin(tokenBody, boundary) : 0;
  // 会員特典マガジン内の無料記事の公開範囲（記事ごと）。未指定なら従来どおりフラグに従う。
  // --article の単発でも --list でも同じ解決を通す（DN-1309）。値の誤りは保存前に止める。
  const memberTrial = fmField('memberTrial');
  const trial = resolveMemberTrial({ memberTrial, trialLineBottomFlag: TRIAL_LINE_BOTTOM, keepMemberLockFlag: KEEP_MEMBER_LOCK });
  if (trial.error) throw new Error(trial.error);
  const suffix = (abs.match(/article(-[^/\\]+)\.md$/) || [])[1] || '';
  const tagsFile = [suffix && join(dirname(abs), `hashtags${suffix}.txt`), join(dirname(abs), 'hashtags.txt')].filter(Boolean).find(existsSync) || null;
  return { abs, publicationHold: fmField('publicationHold') === 'true', rel: relative(ROOT, abs).split('\\').join('/'), noteId, title, bodyH1, body: tokenBody, images, isPaid, isMembership, boundary, expectedImgs, minFreeChars, memberTrial, trial, tagsFile };
}

/**
 * paste 成功検証用の probe を本文から自動導出する。
 * マークダウン記号・URL を含まない「素の散文」行を選び、innerText で確実に一致する 24 字前後を返す。
 * paste 後の innerText.includes(probe) が真なら本文が DOM に載った証拠。
 */
function deriveProbe(body) {
  const lines = body.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  // マークダウン構造・URL・記号を含まない素の行（見出し/箇条書き/引用/表/強調/リンクを除外）
  const clean = lines.filter(s =>
    !/https?:\/\//.test(s) &&
    !/[#>|*_`\[\]()~]/.test(s) &&
    !/^[-+]\s/.test(s) &&
    // 番号付きリスト（1. 〜）は note エディタが <ol> の自動採番にするため、innerText に
    // 「1.」が現れず probe 照合が必ず外れる（2026-07-31: 00-序章 で paste 成功なのに
    // 「probe 未検出」で保存中断＝偽陰性になった）。probe の材料から除く。
    !/^\d+[.)]\s/.test(s) &&
    s.length >= 16
  );
  const pick = clean.length ? clean.sort((a, b) => b.length - a.length)[Math.floor(clean.length / 2)] || clean[0] : null;
  if (pick) {
    const start = Math.max(0, Math.floor((pick.length - 24) / 2));
    return pick.slice(start, start + 24).trim();
  }
  // フォールバック: 記号を剥がした素のテキストの先頭 20 字
  const flat = body.replace(/[#>|*_`\[\]()~\-]/g, '').replace(/https?:\/\/\S+/g, '').replace(/\s+/g, '').trim();
  return flat.slice(0, 20);
}


async function emptyAndPaste(page, body, probe) {
  // 3. 本文置換: Ctrl+A → Delete で空に → ClipboardEvent paste（空エディタ paste 成功条件を再現）
  const ed = page.locator('[contenteditable=true]').first();
  await ed.click(); await sleep(400);
  // 全選択: macOS は Meta+A（Ctrl+A は行頭移動の emacs binding で空化に失敗し本文二重化する）。
  const selectAll = process.platform === 'darwin' ? 'Meta+a' : 'Control+a';
  await page.keyboard.press(selectAll); await sleep(300);
  await page.keyboard.press('Delete'); await sleep(800);
  const emptiedChars = await page.evaluate(() => (document.querySelector('[contenteditable=true]')?.innerText || '').trim().length);
  console.log(`[3a] emptied editor chars=${emptiedChars}`);
  await page.evaluate((b) => {
    const el = document.querySelector('[contenteditable=true]'); el.focus();
    const dt = new DataTransfer(); dt.setData('text/plain', b);
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, body);
  await sleep(3500);
  const edChars = await page.evaluate(() => (document.querySelector('[contenteditable=true]')?.innerText || '').length);
  console.log(`[3b] body pasted, editor chars=${edChars}`);

  // 3c. paste 成功検証（probe が DOM に入ったか）— 無ければ呼び出し側で中断
  const hasProbe = await page.evaluate((p) => (document.querySelector('[contenteditable=true]')?.innerText || '').includes(p), probe);
  console.log(`[3c] probe="${probe}" in editor: ${hasProbe}`);
  return hasProbe;
}

async function cardify(page) {
  // 4. リンクカード化（共有実装 lib/note-cardify.mjs。旧実装の URL見出し化レースは根治済み）
  //    4b. 万一 URL が見出しに化けていたら修復し、残存すれば false（保存させない）。
  try {
    await cardifyBareUrls(page, { tag: '[4]' });
    await repairUrlHeadings(page, { tag: '[4b]' });
    const leftover = await listUrlHeadingsInEditor(page);
    if (leftover.length) {
      console.error(`[4b] ABORT: URL見出しが残存（保存せず中断）: ${leftover.join(' / ')}`);
      return false;
    }
    return true;
  } catch (e) { console.log('[4] cardify skip:', e.message.split('\n')[0]); return true; }
}

/**
 * 4.5. 目次ブロック挿入（H2>=3・最初のh2直前）。note ネイティブ目次（button#toc-setting）。
 * note-publish.mjs Phase 6.5 と同一手順。全文置換で目次が消えるため再挿入する（editor-operations.md）。
 * 挿入後に「目次 < 最初のh2」を DOM で自己検証（導入分断の再発防止・WARN のみ）。screenshot(.tmp/nu-toc-*.png) も残す。
 */
// 目次ノードを最初の h2 の直前に 1 回挿入する（内部）。挿入できたら true。
async function tocInsertOnce(page) {
  await page.click('[contenteditable=true]'); await sleep(400);
  const ok = await page.evaluate(() => {
    const ed = document.querySelector('[contenteditable=true]'); ed.focus();
    const h = ed.querySelector('h2'); if (!h) return false;
    h.scrollIntoView({ block: 'center' });
    const r = document.createRange(); r.selectNodeContents(h); r.collapse(true);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
    return true;
  });
  if (!ok) { console.log('[4.5] h2 未検出 → TOC skip'); return false; }
  await sleep(400);
  await page.keyboard.press('Enter'); await sleep(500);
  await page.keyboard.press('ArrowUp'); await sleep(1000);
  // caret に最も近い +メニュー を座標クリック（.first() は最上部を掴み位置ずれする）
  const box = await page.evaluate(() => {
    const sel = window.getSelection(); const cy = (sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect().top : 0) || 0;
    const b = Array.from(document.querySelectorAll('[aria-label="メニューを開く"]'));
    if (!b.length) return null;
    b.sort((p, q) => Math.abs(p.getBoundingClientRect().top - cy) - Math.abs(q.getBoundingClientRect().top - cy));
    const rr = b[0].getBoundingClientRect(); return { x: rr.left + rr.width / 2, y: rr.top + rr.height / 2 };
  });
  if (!box) { console.log('[4.5] +メニュー(メニューを開く) 未検出'); return false; }
  await page.mouse.click(box.x, box.y); await sleep(1800);
  const toc = page.locator('#toc-setting');
  if (!(await toc.count())) { console.log('[4.5] 目次ボタン(#toc-setting) 未検出'); return false; }
  // 大記事では editor 再描画で Playwright の actionability 待ちが 8s タイムアウトする。
  // DOM native click で stability 待ちを回避（note-attach/境界処理と同型）。
  await page.evaluate(() => document.querySelector('#toc-setting')?.click()); await sleep(2000);
  return true;
}

// 目次ノードが最初の h2 より前にあるか自己検証。{ ok: true|false|null }（null=検出保留）。
async function tocVerify(page) {
  return page.evaluate(() => {
    const ed = document.querySelector('[contenteditable=true]'); if (!ed) return { ok: null, reason: 'no editor' };
    const kids = Array.from(ed.querySelectorAll('*'));
    const isToc = (el) => /table-of-contents/i.test(el.tagName) || el.getAttribute?.('data-name') === 'index' || /(^|\s)toc(\s|$)/i.test(el.className || '');
    const tocIdx = kids.findIndex(isToc);
    const h2Idx = kids.findIndex((el) => el.tagName === 'H2');
    if (tocIdx < 0) return { ok: null, reason: 'toc node 未検出（検証保留・screenshot 参照）' };
    if (h2Idx < 0) return { ok: null, reason: 'h2 未検出' };
    return { ok: tocIdx < h2Idx, tocIdx, h2Idx };
  });
}

// 目次を「最初の h2 の直前」に挿入する。
// 旧実装は body 先頭(selectNodeContents(ed) collapse)に入れ、note の ProseMirror では導入段落
// （例「こんな人のための記事です」）の途中に割り込み、見出し→目次→本文リストと導入を分断する不具合
// になった（2026-07-04 是正・9記事で発生）。再発防止として挿入後に「目次 < 最初のh2」を自己検証し、
// 後ろにあれば誤配置分を除去して 1 回だけ再挿入する。再挿入後も直らない場合は 'misplaced' を返し、
// 呼び出し元がバッチ末尾のサマリで**失敗として可視化**する（WARN ログ埋没による再発の防止）。
// 戻り値: 'ok' | 'skip'(h2<3等) | 'misplaced' | 'unverified'(検出保留)。
async function insertTocBlock(page, noteId) {
  try {
    if (!(await tocInsertOnce(page))) return 'skip';
    let chk = await tocVerify(page);
    if (chk.ok === false) {
      console.log(`[4.5] ⚠ 目次が最初のh2より後（tocIdx=${chk.tocIdx} h2Idx=${chk.h2Idx}）→ 誤配置分を除去して再挿入`);
      // 誤配置の目次ノードを除去してから 1 回だけ入れ直す。
      await page.evaluate(() => {
        const ed = document.querySelector('[contenteditable=true]'); if (!ed) return;
        const isToc = (el) => /table-of-contents/i.test(el.tagName) || el.getAttribute?.('data-name') === 'index' || /(^|\s)toc(\s|$)/i.test(el.className || '');
        ed.querySelectorAll('*').forEach((el) => { if (isToc(el)) el.remove(); });
      });
      await sleep(600);
      await tocInsertOnce(page);
      chk = await tocVerify(page);
    }
    await page.screenshot({ path: join(ROOT, `.tmp/nu-toc-${noteId}.png`) });
    if (chk.ok === true) { console.log('[4.5] 位置検証 OK（目次 < 最初のh2）'); return 'ok'; }
    if (chk.ok === false) { console.log(`[4.5] ⚠ 再挿入後も目次が最初のh2より後（tocIdx=${chk.tocIdx} h2Idx=${chk.h2Idx}）→ サマリで失敗計上`); return 'misplaced'; }
    console.log(`[4.5] 位置検証 保留: ${chk.reason}（.tmp/nu-toc-${noteId}.png で目視）`); return 'unverified';
  } catch (e) { console.log('[4.5] toc skip:', e.message.split('\n')[0]); return 'skip'; }
}

// 本文H1とライブ題名の食い違い（frontmatter に title が無い記事）。最終サマリで surface する。
const TITLE_DRIFTS = [];

async function updateArticle(page, article, probe, parts = ['body'], sync = {}) {
  const { abs, noteId, title, bodyH1, body, images, isPaid, isMembership, boundary, expectedImgs, minFreeChars } = article;
  const doBody = parts.includes('body');
  /** タイトル欄を frontmatter の title に差し替える。差し替えて入力値が一致したら true */
  const setTitleField = async () => {
    try {
      const tl = page.locator('textarea[placeholder*="タイトル"]').first();
      if (!(await tl.count())) { console.log('[4.7] title textarea 未検出（タイトル変更スキップ）'); return false; }
      await tl.click(); await sleep(300);
      await tl.fill(title); await sleep(700);
      const cur = (await tl.inputValue().catch(() => '')) || '';
      const ok = cur.trim() === title.trim();
      console.log(`[4.7] title set: ${ok ? 'OK' : 'MISMATCH cur="' + cur + '"'}`);
      return ok;
    } catch (e) { console.log('[4.7] title set skip:', e.message.split('\n')[0]); return false; }
  };
  const { trialLineBottom, memberLock, expectTrial } = article.trial;
  if (article.memberTrial) console.log(`[trial] frontmatter memberTrial=${article.memberTrial} → ${trialLineBottom ? 'ラインを末尾直前に置く' : '全文会員限定のまま'}`);
  // [5g] の材料: 更新前の公開本文に無く、新しい原稿の公開範囲にある文（DN-0542）。
  // 「更新する」を押しても note 側で確定しないことがあり、[5e] の構造検査だけでは旧版のままでも OK になる。
  // 見える文が変わらない更新（リンクの URL だけの変更など）は、変わったリンク先が公開本文に出たかで確かめる（DN-1309）。
  let updateProbes = []; let updateHrefs = []; let preFetched = false;
  if (doBody && COMMIT && !IMAGES_ONLY) {
    const pre = await fetchNoteBody(noteId);
    if (!pre.error && !pre.unmeasurable) {
      preFetched = true;
      const range = { isPaid, boundary, trialTail: trialLineBottom };
      updateProbes = pickUpdateProbes(visibleProbeLines(body, range), liveBodyText(pre.body));
      updateHrefs = pickUpdateHrefs(visibleHrefs(body, range), pre.body);
    }
  }
  console.log(`\n[article] ${noteId} — ${abs.split(/[/\\]/).slice(-2).join('/')}${parts.join(',') === 'body' ? '' : `（${parts.join('・')}）`}`);

  // 2. 編集 URL へ遷移
  const editUrl = `https://editor.note.com/notes/${noteId}/edit`;
  await page.goto(editUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(3000);
  try {
    await page.waitForSelector('[contenteditable=true]', { timeout: 30000 });
  } catch {
    console.error('[FAIL] editor not loaded for', noteId);
    await page.screenshot({ path: join(ROOT, `.tmp/nu-fail-${noteId}.png`) });
    return false;
  }
  await sleep(2000);
  console.log(`[2] editor loaded: ${page.url()}`);

  // 2b. カバー（本文より先。note はカバーの削除・アップロードを「更新する」より前に live へ書くので dry-run では触らない）
  if (parts.includes('cover')) {
    if (!sync.coverTarget) { abortReason = 'cover-failed'; console.error('[cover] FAIL: カバーの描画入力が対象一覧に無い'); return false; }
    if (!COMMIT) console.log('[cover] dry-run（差し替えない）');
    else {
      const { buffer } = await renderNoteCharacterCover(ROOT, sync.coverTarget.input);
      const out = join(ROOT, sync.coverTarget.imagePath);
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, buffer);
      const r = await replaceCoverInEditor(page, out);
      if (!r.ok) { abortReason = 'cover-failed'; console.error(`[cover] FAIL: ${r.reason}`); await page.screenshot({ path: join(ROOT, `.tmp/nu-cover-${noteId}.png`) }); return false; }
      sync.coverFile = out;
    }
  }

  // --images-only: 全文置換せず既存本文の各画像アンカー直後に画像を追加するのみ。
  //   PDF 添付カード・有料境界・本文に一切触らない（過去問PDF 有料記事の画像欠落修復用）。
  if (IMAGES_ONLY) {
    if (!images.length) { console.log('[img-only] SoT に画像なし → skip'); return true; }
    const liveImgs = await countEditorImages(page);
    if (liveImgs >= images.length) { console.log(`[img-only] 既に img=${liveImgs}>=${images.length} → 冪等skip`); return true; }
    if (!COMMIT) { console.log('[img-only] dry-run（--commit で実挿入）'); return true; }
    const r = await insertImagesAfterAnchors(page, images, { tag: '[4.4]' });
    if (r.failed.length && !IMG_LENIENT) { console.error(`[4.4] ABORT: 画像挿入に失敗（${r.failed.length}件）→ 保存しない（--img-lenient で続行可）`); await page.screenshot({ path: join(ROOT, `.tmp/nu-imgfail-${noteId}.png`) }); return false; }
    if (!r.settled && !IMG_LENIENT) { abortReason = settleAbortReason(r.settle); console.error(`[4.4] ABORT: 画像が CDN 確定せず（${abortReason}・保存すると live で欠落）→ 再実行`); await page.screenshot({ path: join(ROOT, `.tmp/nu-imgsettle-${noteId}.png`) }); return false; }
    const live = await publishLive(page, noteId, boundary, isPaid, {
      keepBoundary: KEEP_BOUNDARY,
      trialLineBottom,
      membershipLock: isMembership || memberLock,
      expectTrial,
    });
    if (!live) { console.error(`[FAIL] ライブ反映に失敗: ${noteId}`); return false; }
    const chk = await assertLiveBody(noteId, { expectedImgs, paid: isPaid, minFreeChars, sourceUrls: extractSourceUrls(body) });
    if (chk.fetchError) console.log(`[5e] WARN: API検証未達（${chk.fetchError}）→ 手動確認`);
    else if (!chk.ok) { console.error(`[5e] FAIL: live不整合 ${formatLiveIssues(chk, expectedImgs)} → 手動確認`); return false; }
    else console.log(`[5e] API 実体検証 OK（img=${chk.imgLive} 空引用0 URL見出し0 太字記号0 リンク切れ0 切れたURL0）`);
    console.log(`[OK] ${noteId} 画像のみ反映完了`);
    return true;
  }

  let toReattach = [];
  if (doBody) {
  // 3-pre. 添付ファイル保護ゲート（2026-07-28 新設）
  // 全文置換（Ctrl+A → Delete）は本文内の PDF 添付カードごと消す。SoT の markdown には添付が
  // 存在しないので paste では戻らず、購入者が PDF を受け取れなくなる。既存添付を検出したら
  // 既定で中断し、意図的に消す場合だけ --allow-attachment-loss を明示させる。
  const attachedPdfs = await listAttachedFiles(page);
  // --reattach-pdf: 消える添付を同じセッションで貼り直す前提で全文置換を許可する。
  // ローカルに実ファイルが揃っていることを**置換前に**確認し、1つでも欠けたら本文を触らない
  // （消してから「戻せません」では購入者が PDF を受け取れないまま復旧不能になる）。
  // ★最重要ゲート（2026-07-31 の事故を機械で止める）★
  // ソースに PDF があるのに live の本文に添付が 1 つも無い＝**添付が既に失われている**疑い。
  // このまま全文置換すると「添付なし」を正として上書きし、失われた状態を確定させてしまう。
  // 実際に起きた連鎖: note の 1 日 100 件アップロード上限に達して添付復元が失敗 →「保存しない」で
  // 中断したがエディタ側は添付削除済み → 失敗理由を確かめず再実行 → 添付なしで保存され、
  // 購入者が受け取るはずの PDF 3 本が live から消えた。
  const copy = REATTACH_PDF ? deliveryCopy(abs, ROOT) : null;
  const problem = deliveryProblem(copy);
  if (problem) {
    abortReason = 'pdf-missing';
    console.error('[FAIL] --reattach-pdf: 本文を変更しません ' + problem);
    return false;
  }
  if (REATTACH_PDF && attachedPdfs.length === 0) {
    const dir0 = dirname(abs);
    const hasPdf = [dir0, join(dir0, 'pdf')].some((d) => existsSync(d) && readdirSync(d).some((f) => /\.pdf$/i.test(f)));
    if (hasPdf) {
      // この記事のものだけを数える。dir には同じ年度の別設問の PDF も並ぶ。
      const expected = expectedPdfs(abs, { root: ROOT });
      const { data } = await fetchNoteData(noteId);
      const publishedCount = publicAttachmentCount(data, noteId);
      const files = resolveLocalFiles(expected, dir0, { existsSync, readdirSync, join, copy });
      if (!files.missing.length && isDraftOnlyLoss({ editorCount: 0, expectedCount: expected.length, publishedCount })) {
        toReattach = files.resolved;
        console.log(`[3-pre] --reattach-pdf: 下書きだけ添付が無い（公開版は ${publishedCount} 件）→ 置換後に貼り直す（${toReattach.map((r) => r.base).join(' / ')}）`);
      } else {
        console.error(`[FAIL] --reattach-pdf: ソースに PDF があるのに live 本文の添付が 0 件 → 更新しない: ${noteId}（期待 ${expected.length} 件 / 公開版 ${publishedCount ?? '読めない'} 件）`);
        console.error('  添付が既に失われている疑い。このまま更新すると「添付なし」を正として上書きしてしまう。');
        console.error(`  1) 実査:   npm run check-note-attachments:live -- --only ${noteId}`);
        for (const f of expected) console.error(`  2) 復旧:   node scripts/note/note-attach-file.mjs --note ${noteId} --file "${f}" --commit`);
        console.error('  3) 復旧後にこのコマンドを再実行する（note のアップロードは 1 日 100 件が上限。翌日に回す判断も要る）');
        return false;
      }
    }
  }
  if (attachedPdfs.length && REATTACH_PDF) {
    const dir = dirname(abs);
    const { resolved, missing, poolSize } = resolveLocalFiles(attachedPdfs, dir, { existsSync, readdirSync, join, copy });
    if (missing.length) {
      // **エディタを一切触っていない段階で止まる**（[3a] emptied / [3b] pasted の前）。
      // 汎用の中断理由にすると次回 --force-retry ゲートに掛かり、PDF を用意しても
      // 自動では再開できなくなる（2026-08-25 に実際に詰まった）。img-settle と同じく
      // 「保存前に止まる中断」として区別する。
      abortReason = 'pdf-missing';
      console.error(`[FAIL] --reattach-pdf: live の添付 ${attachedPdfs.length} 件のうち ${missing.length} 件がローカルに無いか一意に決まらない → 本文を触らず中断: ${noteId}`);
      for (const m of missing) console.error(`         見つからない: ${m}（探索: ${dir} と ${dir}/pdf・候補${poolSize}件）`);
      console.error('  復旧: Drive vault から取り寄せる（node scripts/storage/drive-vault-sync.mjs --pull --path <記事dir>/pdf/ --commit）か、spec から再生成する');
      console.error(`         node scripts/note/magazine-to-pdf.mjs --spec <マガジンのフォルダ>/magazine-pdf.json`);
      return false;
    }
    toReattach = resolved;
    console.log(`[3-pre] --reattach-pdf: 添付 ${resolved.length} 件を置換後に貼り直す（${resolved.map((r) => r.base).join(' / ')}）`);
  }
  // 日次上限は本文を消す前に判定する。note は未公開でもエディタの変更を保持するため、
  // 復元時まで待って止めると翌日の再開時に「添付なし」の下書きが残ってしまう。
  const usedToday = attachedTodayCount();
  if (toReattach.length && usedToday + toReattach.length > ATTACH_DAILY_LIMIT) {
    abortReason = 'attachment-daily-limit';
    console.error(`[3-pre] ABORT: 本日の添付アップロードが上限に達する（済 ${usedToday} + 今回 ${toReattach.length} > ${ATTACH_DAILY_LIMIT}）→ 本文を触らず翌日に再開: ${noteId}`);
    return false;
  }
  // 添付を失った/失いかけた事実を負債として残すヘルパー。
  // 「保存していないから無害」は **live に限った話**で、エディタ側は添付削除済みのまま残る。
  // 失敗理由を確かめず再実行すると「添付なし」を正として保存してしまう（2026-07-31 の消失事故）。
  // よって **--reattach-pdf の復元失敗・上限到達も負債として記録**し、再添付まで surface する。
  const recordAttachmentDebt = (reason, files) => {
    try {
      const LOSS_LOG = join(ROOT, '.claude/state/note-attachment-loss.json');
      const j = existsSync(LOSS_LOG) ? JSON.parse(readFileSync(LOSS_LOG, 'utf8')) : { pending: [] };
      j.pending = (j.pending || []).filter((x) => x.noteId !== noteId);
      j.pending.push({ noteId, at: new Date().toISOString(), reason, dropped: files, note: '再添付するまで負債。note-attach-batch 成功時に自動で消える' });
      mkdirSync(dirname(LOSS_LOG), { recursive: true });
      writeFileSync(LOSS_LOG, JSON.stringify(j, null, 2) + '\n');
      console.error(`[loss] 負債として記録（${reason}）→ .claude/state/note-attachment-loss.json`);
    } catch (e) { console.error('[loss] 記録に失敗:', e.message); }
  };

  // --allow-attachment-loss で意図的に添付を捨てる場合、**その事実をどこにも残さない**と
  // 「反映後に必ず再添付する」という口約束だけになり、忘れても次の live 実査（手動）まで
  // 誰も気づかない。中断は note-update-aborted.json に残るのに、意図的な消失は無記録だった。
  // ここで負債として記録し、check-note-delivery-due が未解消なら surface する（2026-08-11 新設）。
  if (attachedPdfs.length && ALLOW_ATTACH_LOSS && !REATTACH_PDF) {
    recordAttachmentDebt('--allow-attachment-loss で意図的に破棄', attachedPdfs);
  }
  if (attachedPdfs.length && !ALLOW_ATTACH_LOSS && !REATTACH_PDF) {
    console.error(`[FAIL] 本文に PDF 添付カード ${attachedPdfs.length} 件を検出 → 全文置換すると消えるため中断: ${noteId}`);
    for (const f of attachedPdfs) console.error(`         ${f}`);
    console.error('  対処: 添付を貼り直しつつ本文を差し替えるなら --reattach-pdf（推奨・同一セッションで復元）。');
    console.error('        画像だけ直すなら --images-only（本文・添付・有料境界を触らない）。');
    console.error('        本文を差し替えるなら --allow-attachment-loss を付け、反映後に必ず再添付する:');
    console.error(`        node scripts/note/note-attach-file.mjs --note ${noteId} --file <pdf> --commit`);
    return false;
  }

  // 3. 全文置換（empty→paste→probe 検証）
  const hasProbe = await emptyAndPaste(page, body, probe);
  if (!hasProbe) {
    console.error(`[FAIL] paste 失敗（probe 未検出）。保存せず中断（空更新事故防止）: ${noteId}`);
    await page.screenshot({ path: join(ROOT, `.tmp/nu-pastefail-${noteId}.png`) });
    return false;
  }

  // 3d. 画像トークン数 assert（paste で本文が化けていないか）
  if (images.length) {
    const tokCount = await page.evaluate(() => ((document.querySelector('[contenteditable=true]')?.innerText || '').match(/〔〔IMG:\d+〕〕/g) || []).length);
    console.log(`[3d] 画像トークン: editor=${tokCount} / SoT=${images.length}`);
    if (tokCount !== images.length) {
      console.error(`[FAIL] 画像トークン数不一致（paste 化け疑い）→ 保存せず中断: ${noteId}`);
      await page.screenshot({ path: join(ROOT, `.tmp/nu-tokenfail-${noteId}.png`) });
      return false;
    }
  }

  // 4. リンクカード化（URL見出し残存時は保存せず中断＝壊れた本文を絶対に反映しない）
  const cardOk = await cardify(page);
  if (!cardOk) {
    await page.screenshot({ path: join(ROOT, `.tmp/nu-urlheading-${noteId}.png`) });
    return false;
  }

  // 4.4 本文画像アップロード（トークン段落 → 実画像）。leftover 残存/失敗は保存せず中断。
  if (images.length) {
    const r = await insertImagesAtPlaceholders(page, images, { tag: '[4.4]' });
    if (r.interrupted) {
      abortReason = r.interrupted;
      const message = abortReason === 'img-lost' ? '挿入した画像がエディタに無い' : '画像が CDN 確定せず';
      console.error('[4.4] ABORT: ' + message + ' → 後続の置換と保存を中止');
      await page.screenshot({ path: join(ROOT, '.tmp/nu-' + abortReason + '-' + noteId + '.png') }).catch(() => {});
      return false;
    }
    if (r.leftover.length) { console.error(`[4.4] ABORT: 画像トークン残存（${r.leftover.join(' ')}）→ 保存しない`); await page.screenshot({ path: join(ROOT, `.tmp/nu-imgleft-${noteId}.png`) }); return false; }
    if (r.failed.length && !IMG_LENIENT) { console.error(`[4.4] ABORT: 画像挿入に失敗（${r.failed.length}件）→ 保存しない（--img-lenient で続行可）`); await page.screenshot({ path: join(ROOT, `.tmp/nu-imgfail-${noteId}.png`) }); return false; }
    if (!r.settled && !IMG_LENIENT) {
      // blob のまま（待てば通る）と、エディタから消えた（待っても直らない）を別の中断理由で残す（DN-0273）。
      abortReason = settleAbortReason(r.settle);
      if (abortReason === 'img-lost') console.error(`[4.4] ABORT: 挿入した画像がエディタに無い（${r.settle.missing} 枚消失・保存すると live で欠落）→ 待ちを伸ばさず単発で再実行`);
      else console.error('[4.4] ABORT: 画像が CDN 確定せず（保存すると live で欠落）→ 再実行');
      await page.screenshot({ path: join(ROOT, `.tmp/nu-${abortReason === 'img-lost' ? 'imglost' : 'imgsettle'}-${noteId}.png`) });
      return false;
    }
  }

  // 4.5 目次ブロック（H2>=3・最初のh2直前・--no-toc で抑止）。全文置換で消えるため再挿入。
  const h2count = (body.match(/^##\s+/gm) || []).length;
  if (!argv.includes('--no-toc') && h2count >= 3) {
    const tocStatus = await insertTocBlock(page, noteId);
    if (tocStatus === 'misplaced') tocProblems.push(noteId);
  }

  // 4.6 PDF 添付の復元（--reattach-pdf）。全文置換で消えた添付を、保存前に同じセッションで貼り直す。
  //     有料記事では本文末尾＝有料エリア内に入るため、無料プレビューへ漏れない（note-attach-file と同型）。
  //     1 件でも貼り直せなければ保存しない＝「添付が消えたまま更新」を絶対に作らない。
  if (toReattach.length) {
    for (const f of toReattach) {
      const r = await attachFileInEditor(page, f.abs);
      if (!r.ok) {
        console.error(`[4.6] ABORT: 添付の復元に失敗（${f.base}: ${r.reason}）→ 保存しない: ${noteId}`);
        await page.screenshot({ path: join(ROOT, `.tmp/nu-reattachfail-${noteId}.png`) });
        recordAttachmentDebt(`添付の復元に失敗（${f.base}: ${r.reason}）`, toReattach.map((x) => x.base));
        return false;
      }
      recordAttach(noteId, relative(ROOT, f.abs));
      console.log(`[4.6] 添付を復元: ${f.base}（embeds ${r.embedsBefore}→${r.embedsAfter}・本日 ${attachedTodayCount()}/${ATTACH_DAILY_LIMIT}）`);
    }
    // 復元後の実体確認: 元と同じ本数のファイルカードが本文にあるか
    const now = await listAttachedFiles(page);
    if (now.length < toReattach.length) {
      console.error(`[4.6] ABORT: 復元後の添付が ${now.length}/${toReattach.length} 件しかない → 保存しない: ${noteId}`);
      recordAttachmentDebt(`復元後の添付が ${now.length}/${toReattach.length} 件`, toReattach.map((x) => x.base));
      return false;
    }
    console.log(`[4.6] 添付復元 OK（${now.length} 件）`);
  }

  // 4.7 タイトル変更（frontmatter に title があるとき）。edit 画面のタイトル textarea を差し替える。
  //     もくじの便益タイトル刷新など、本文と同時にタイトルも変えたいケース用。--no-title で抑止。
  if (title && !argv.includes('--no-title')) {
    await setTitleField();
  } else if (!argv.includes('--no-title')) {
    // frontmatter に title が無いと、本文の H1 をいくら直してもライブのタイトルは古いまま残る。
    // それでも従来は ok を返していたため「5/5 成功」なのに全タイトルが誤記のまま、という
    // 偽成功が起きた（2026-08-13・コンクリート主任技士 5 本。資格名が誤ったまま販売継続）。
    // タイトルは記事の最も目立つ要素なので、本文 H1 とライブ題名の食い違いを必ず surface する。
    try {
      const h1 = bodyH1;
      const tl = page.locator('textarea[placeholder*="タイトル"]').first();
      const cur = (await tl.count()) ? ((await tl.inputValue().catch(() => '')) || '').trim() : '';
      if (h1 && cur && h1 !== cur) {
        TITLE_DRIFTS.push({ noteId, h1, live: cur });
        console.log(`[4.7] ★ タイトル未更新: 本文H1「${h1}」に対しライブ題名は「${cur}」のまま。`);
        console.log('       frontmatter に title: を足して再実行しないと、ライブのタイトルは古いまま残る。');
      }
    } catch (e) {
      // 黙って握り潰すと、検出コード自体が壊れていても気づけない（2026-08-13 に実発生＝
      // スコープ外の変数を参照して ReferenceError になり、この警告が一度も出ていなかった）。
      console.log('[4.7] タイトル突合を実施できず:', e.message.split('\n')[0]);
    }
  }

  } // doBody

  // 題名だけの更新（--sync の title 部品・--parts title）。本文は触らず、タイトル欄だけ差し替えて「更新する」
  if (!doBody && parts.includes('title')) {
    if (!title) { abortReason = 'title-missing'; console.error('[title] FAIL: frontmatter に title が無い → 保存しない'); return false; }
    if (!(await setTitleField())) { abortReason = 'title-failed'; console.error('[title] FAIL: タイトル欄を差し替えられない → 保存しない'); return false; }
  }

  // 5. 手動確定（--pause）: 本文差替まで済ませ、タイトル変更＋更新確定はユーザーに委ねる。
  //    無料記事の「更新する」自動確定は未検証、かつタイトル変更ツールが無いため、この2つを同一
  //    セッションで手動処理する（P4 もくじ live 反映）。ブラウザを閉じるとスクリプトが終了する。
  if (PAUSE) {
    await page.screenshot({ path: join(ROOT, `.tmp/nu-pause-${noteId}.png`), fullPage: false });
    console.log('\n========================================');
    console.log(`[PAUSE] 本文を差し替えました（${noteId}）。ブラウザで手動で仕上げてください:`);
    console.log('  1. タイトル欄を新しいタイトルに書き換える');
    if (title) console.log(`     新タイトル: ${title}`);
    console.log('  2. 右上「公開に進む」→「更新する」をクリック');
    console.log('  3. フォロワー通知は「いいえ（しない）」を選ぶ');
    console.log('  4. 反映を確認したらブラウザのウィンドウを閉じる（閉じると本スクリプトが終了）');
    console.log('  ※ 閉じる前に必ず「更新する」まで完了すること（未確定で閉じると下書きは破棄されます）');
    console.log('========================================\n');
    // ブラウザ close で解除。手動作業を待つため最大 30 分の安全タイムアウトを付す。
    await Promise.race([
      new Promise((res) => ctx.once('close', res)),
      new Promise((res) => setTimeout(res, 30 * 60 * 1000)),
    ]);
    console.log(`[PAUSE] セッション終了（${noteId}）。API で反映を実査してください: curl --ssl-no-revoke https://note.com/api/v3/notes/${noteId}`);
    return true;
  }

  // 5'. ライブ反映 or dry-run
  if (!COMMIT) {
    await page.screenshot({ path: join(ROOT, `.tmp/nu-dry-${noteId}.png`), fullPage: false });
    console.log(`[dry-run] paste まで成功（未反映）。スクショ: .tmp/nu-dry-${noteId}.png。実反映は --commit。`);
    return true;
  }
  // タグ: ログイン済みの API で今のタグを読み、原稿（hashtags*.txt）と同じ集合にする計画を作る（公開設定画面で反映）
  let tagPlan = null; let tagRejected = []; let tagLiveCount = 0;
  if (parts.includes('tags')) {
    const desired = article.tagsFile ? readFileSync(article.tagsFile, 'utf8').split(/\s+/).map((t) => t.trim().replace(/^#/, '')).filter(Boolean) : [];
    const cur = await readNoteAsAuthor(ctx, noteId);
    if (!cur || cur.unmeasurable || !desired.length) { abortReason = 'tags-unreadable'; console.error('[tags] FAIL: 今のタグか原稿のタグを読めない → 保存しない'); return false; }
    tagLiveCount = cur.tags.length;
    tagPlan = planTagSync({ live: cur.tags, desired: [...new Set(desired)], prune: true });
    console.log(`[tags] live=${cur.tags.length} 原稿=${desired.length} → 追加${tagPlan.addable.length}・削除${tagPlan.extra.length}`);
  }
  const report = {};
  const live = await publishLive(page, noteId, boundary, isPaid, {
    keepBoundary: KEEP_BOUNDARY,
    trialLineBottom,
    membershipLock: isMembership || memberLock,
    expectTrial,
    preserveLines: !doBody,
    report,
    onSettings: tagPlan?.changed ? async (pg) => {
      const applied = await applyTagsOnSettings(pg, { add: tagPlan.addable, remove: tagPlan.extra });
      if (!applied.ok) console.error(`[tags] ABORT: ${applied.reason} → 保存しない`);
      tagRejected = applied.rejected;
      return applied.ok;
    } : null,
  });
  if (!live) { abortReason = report.reason || null; console.error(`[FAIL] ライブ反映に失敗: ${noteId}${report.reason ? `（${report.reason}）` : ''}`); return false; }

  // 5f. カバー・タグ・題名の実体確認と記録（ログイン済み API。確かめられない部品は記録せず、次回また対象に残す）
  const titleApplied = Boolean(title) && !argv.includes('--no-title') && (doBody || parts.includes('title'));
  if (parts.includes('cover') || tagPlan || titleApplied) {
    await sleep(3000);
    const after = await readNoteAsAuthor(ctx, noteId);
    if (titleApplied) {
      if (after?.name && after.name.trim() === title.trim()) {
        if (recordPublishedTitleHash(article.rel)) console.log('[5f] 題名を確認・記録');
      } else console.error(`[5f] WARN: note の題名が原稿の title と違う（note「${after?.name ?? '?'}」）→ 記録しない（次回また反映する）`);
    }
    if (parts.includes('cover')) {
      if (after?.eyecatch && !sameImage(after.eyecatch, sync.coverBefore)) {
        const ledger = readLedger();
        recordCover(ledger, sync.coverTarget, { design: sync.design.article, noteKey: noteId, liveUrl: after.eyecatch, sha256: sha256File(sync.coverFile) });
        writeLedger(ROOT, ledger);
        console.log('[5f] カバー差し替えを確認・記録');
      } else console.error('[5f] WARN: カバーの画像 URL が変わっていない → 記録しない（次回また差し替える）');
    }
    if (tagPlan) {
      const v = after && !after.unmeasurable ? verifyTagSync({ after: after.tags, plan: tagPlan, liveCount: tagLiveCount, rejected: tagRejected }) : { ok: false };
      if (v.ok && !v.rejected.length && article.tagsFile && recordPublishedTagHash(relative(ROOT, article.tagsFile))) console.log(`[5f] タグを確認・記録（live=${after.tags.length}）`);
      else console.error(`[5f] WARN: タグが原稿どおりにならない${v.rejected?.length ? `（入力不可: ${v.rejected.join(' ')} → 原稿の hashtags を直す）` : ''} → 記録しない`);
    }
  }
  if (!doBody) { console.log(`[OK] ${noteId} ライブ反映完了`); return true; }

  // 5e. 公開後 API 実体検証（自動化）: URL見出し / 空引用 / 画像の欠落・過多 / 太字記号 / 存在しないサイトリンク。
  //     ネットワーク失敗は WARN（手動確認へフォールバック）、検出は FAIL。
  const chk = await assertLiveBody(noteId, { expectedImgs, paid: isPaid, minFreeChars, sourceUrls: extractSourceUrls(body) });
  if (chk.fetchError) {
    console.log(`[5e] WARN: API検証がネットワークで未達（${chk.fetchError}）→ 手動確認: curl --ssl-no-revoke https://note.com/api/v3/notes/${noteId}`);
  } else if (!chk.ok) {
    console.error(`[5e] FAIL: 公開本文に不整合: ${formatLiveIssues(chk, expectedImgs)} → 再実行 or note エディタで手動修正`);
    return false;
  } else if (!isPaid && !isMembership && !trialLineBottom && !memberLock && chk.isLimited === true) {
    // 無料記事なのに会員限定になった＝未ログインで読めない（中身を検査できず img=0 でも OK に見える）
    console.error(`[5e] FAIL: 無料記事が会員限定（is_limited=true）で公開された。--trial-line-bottom で再実行して読める状態に戻す: ${noteId}`);
    return false;
  } else {
    console.log(`[5e] API 実体検証 OK（URL見出し0 空引用0 太字記号0 リンク切れ0 切れたURL0 img=${chk.imgLive}）`);
  }
  // 5g. 本文が実際に新しくなったか（DN-0542）。新しい文が 1 つも公開本文に出なければ、更新は確定していない。
  if (!chk.fetchError) {
    let verdict = updateVerdict(updateProbes, '', { hrefProbes: updateHrefs });
    for (let i = 0; i < 3 && verdict === 'not-updated'; i++) {
      if (i) await sleep(5000);
      const post = await fetchNoteBody(noteId);
      if (post.error || post.unmeasurable) { verdict = 'unknown'; break; }
      verdict = updateVerdict(updateProbes, liveBodyText(post.body), { hrefProbes: updateHrefs, postHtml: post.body });
    }
    const what = `新しい文 ${updateProbes.length} 件・新しいリンク先 ${updateHrefs.length} 件`;
    if (verdict === 'not-updated') {
      console.error(`[5g] FAIL: 公開本文が新しくなっていない（${what}のどれも出ていない）。`
        + ' note 側で更新が確定していない。.tmp の nu-done スクリーンショットで公開設定の画面を確かめて再実行する: ' + noteId);
      return false;
    }
    if (verdict === 'updated') console.log(`[5g] 本文の更新を確認（${what}のうち一致あり）`);
    else if (verdict === 'unknown') console.log('[5g] WARN: 更新後の公開本文を取得できず、更新を確かめられない → 手動確認');
    else if (!preFetched) console.log('[5g] WARN: 更新前の公開本文を取得できず、確認に使う文・リンクを選べなかった → 手動確認');
    else console.log('[5g] 公開範囲に新しい文も新しいリンク先も無い更新（見える本文は変わらない）→ 確かめる材料が無い');
  }
  if (toReattach.length) clearAttachmentLoss({ root: ROOT, noteId });
  console.log(`[OK] ${noteId} ライブ反映完了`);
  return true;
}

const articles = loadArticles();
console.log(`=== note-update-body: ${articles.length} 件 / mode=${COMMIT ? 'COMMIT(ライブ反映)' : 'DRY-RUN(反映しない)'}${SYNC ? ' / 記事単位の同期' : ''} ===`);

// --sync: 記事ごとの反映計画（未反映の部品と、止まっている理由）。--parts: 部品を明示。どちらも無ければ本文だけ。
// 本文の有料境界で止まった記事は、著者確認後に明示した単発だけ再判定する。
const retryBoundaryPath = FORCE_RETRY && ARTICLE_ARG && !LIST_ARG
  ? relative(ROOT, resolve(ROOT, ARTICLE_ARG)).split('\\').join('/') : undefined;
const planByPath = SYNC ? new Map((await buildSyncPlan(ROOT, { retryBoundaryPath })).items.map((i) => [i.path, i])) : null;
const needCover = SYNC || (PARTS_ARG || '').includes('cover');
const coverTargets = needCover ? new Map((await loadNoteCoverInventory(ROOT)).targets.filter((t) => t.kind === 'article').map((t) => [t.source, t])) : null;
const design = needCover ? designVersions(ROOT) : null;
function partsFor(rel) {
  if (PARTS_ARG) return { parts: PARTS_ARG.split(',') };
  if (!SYNC) return { parts: ['body'] };
  const item = planByPath.get(rel);
  if (!item) return { skip: '公開済み記事の反映計画に無い（未公開・noteId 無し）' };
  if (item.status === 'synced') return { skip: '反映済み（未反映の部品なし）' };
  if (item.status === 'blocked' && !(FORCE_RETRY && ['aborted', 'trial-guard'].includes(item.blocker))) return { skip: `止まっている: ${item.blocker}` };
  return { parts: item.parts };
}
let skipped = 0;

const ctx = await launchNoteContext();

let ok = 0, fail = 0, deferred = 0;
try {
  const page = ctx.pages()[0] || (await ctx.newPage());

  // 1. account ゲート
  await page.goto('https://note.com/settings/account', { waitUntil: 'domcontentloaded', timeout: 60000 });
  let acct = false;
  for (let i = 0; i < 10; i++) {
    await sleep(2000);
    if (/dobokunote/.test(await page.evaluate(() => document.body.innerText || ''))) { acct = true; break; }
  }
  if (!acct) { console.error('ABORT: account != dobokunote'); await ctx.close(); process.exit(2); }
  console.log('[1] account gate OK (dobokunote)');

  let consecFail = 0;
  for (const artPath of articles) {
    try {
      abortReason = null; // 前の記事の理由を持ち越さない
      const parsed = parseArticle(artPath);
      if (parsed.publicationHold) {
        console.log('[skip] 公開承認待ち', parsed.rel);
        skipped++;
        continue;
      }
      const want = partsFor(parsed.rel);
      if (want.skip) { console.log(`\n[skip] ${parsed.noteId} ${want.skip}: ${parsed.rel}`); skipped++; continue; }
      const sync = { design };
      if (want.parts.includes('cover')) {
        sync.coverTarget = coverTargets.get(parsed.rel);
        sync.coverBefore = (await readNoteAsAuthor(ctx, parsed.noteId))?.eyecatch || null;
      }
      // probe: 単一記事は --probe 優先、それ以外は本文から自動導出（list 時は各記事ごと自動）
      const probe = (articles.length === 1 && PROBE_ARG) ? PROBE_ARG : deriveProbe(parsed.body);
      // 前回この記事で中断していたら、エディタに壊れた状態が残っている可能性がある。
      // 確かめずに再実行して「汚れた状態」を上書き保存する事故（2026-07-31）を機械で止める。
      //
      // ただし **保存前に止まる中断は汚れを残さない**ので、同じゲートを掛けると復旧できない
      // だけになる。img-settle（CDN 確定待ちのタイムアウト）は insertImages の段階で
      // 保存に到達せず return するため、エディタの状態は前回実行前と同じ＝再実行が安全。
      // 2026-08-17 の一括反映では画像持ち記事の 40% がこれで落ち、--force-retry を人が
      // 付けて回す以外に前へ進めなかった（2026-08-18 是正）。
      const prevAbort = abortedEntry(parsed.noteId);
      // 保存前に止まる中断＝エディタに汚れを残さないので自動再試行してよい。
      //   img-settle  … insertImages で CDN 確定待ちに失敗（本文差替後・保存前）
      //   img-lost    … 同じ確定待ちの段階で、挿入した画像がエディタから消えていた（保存前・DN-0273）
      //   pdf-missing … --reattach-pdf の実体確認で失敗（**本文差替の前**・editor loaded 直後）
      // 集合の定義は lib/note-sync-plan.mjs の SAFE_ABORTS（反映計画と同じ判定）
      const prevWasSafe = SAFE_ABORTS.has(prevAbort?.reason);
      if (prevWasSafe) {
        console.log(`[retry] ${parsed.noteId} は前回 ${prevAbort.reason} で中断（${prevAbort.at}）。保存前に止まっているので自動再試行する`);
      }
      if (prevAbort && !prevWasSafe && !FORCE_RETRY) {
        console.error(`[SKIP] ${parsed.noteId} は前回中断している（${prevAbort.at}: ${prevAbort.reason}）`);
        console.error('  note のエディタには中断時の状態（全文置換済み・添付削除済み等）が残る。');
        console.error('  live を実査して問題がないことを確認してから --force-retry を付けて再実行すること:');
        console.error(`    npm run check-note-attachments:live -- --only ${parsed.noteId}`);
        fail++; consecFail++;
        if (articles.length > 1 && consecFail >= MAX_CONSEC_FAIL) { console.error('\n[ABORT] 連続 SKIP/失敗で中断'); break; }
        continue;
      }
      // 1 記事の上限時間。エディタの操作が応答せず無言で止まると、バッチ全体が止まったまま誰も気づかない
      // （2026-11-27 に 4フェーズ学習法で 15 分以上止まった・DN-1313）。上限を超えたら中断として記録し、
      // ページの状態が分からないので残りの記事は流さない。
      let timer;
      const timedOut = new Promise((r) => { timer = setTimeout(() => r('timeout'), ARTICLE_TIMEOUT_MS); });
      const result = await Promise.race([updateArticle(page, parsed, probe, want.parts, sync), timedOut]);
      clearTimeout(timer);
      if (result === 'timeout') {
        recordAbort(parsed.noteId, 'article-timeout');
        console.error(`[TIMEOUT] ${parsed.noteId} が ${ARTICLE_TIMEOUT_MS / 60000} 分で終わらない → 中断として記録し、残りを流さない（エディタの状態を確かめてから --force-retry）`);
        fail++;
        break;
      }
      if (result) {
        // 下書きで貼り付けに成功しても、前回の中断を解消した証明にはならない。
        if (COMMIT) clearAbort(parsed.noteId);
        ok++;
        // フル本文を live 反映できた → 本文・本文画像/PDF（上げ直し・貼り直し済み）のハッシュを in-sync 化（--commit 時のみ）。
        // カバーとタグは updateArticle が API で確かめてから記録する。
        if (COMMIT && want.parts.includes('body')) {
          if (recordPublishedHash(parsed.rel)) console.log(`[hash] ${parsed.rel} 再公開ハッシュ更新`);
          recordPublishedAssetHash(parsed.rel);
        }
        // 設定画面を通って境界を再設定/保持したので、live 影響メタも in-sync 化する。
        if (COMMIT) recordPublishedMetaHash(parsed.rel);
        consecFail = 0;
      } else {
        recordAbort(parsed.noteId, abortReason ?? '更新フローが false を返した（保存せず中断）');
        if (abortReason === 'attachment-daily-limit') {
          deferred = articles.length - ok - fail - skipped;
          console.log(`[DEFER] ${parsed.noteId} attachment-daily-limit: ${deferred} 本を翌日以降に再試行（本文は未変更）`);
          break;
        }
        fail++; consecFail++;
      }
    } catch (e) {
      console.error('[ERROR]', artPath, e.message);
      try { const pj = parseArticle(artPath); recordAbort(pj.noteId, e.message); } catch {}
      fail++; consecFail++;
    }
    if (articles.length > 1 && consecFail >= MAX_CONSEC_FAIL) {
      console.error(`\n[ABORT] ${consecFail} 本連続で失敗 → 残り ${articles.length - (ok + fail)} 本を実行せず中断。`);
      console.error('  系統的な原因（note の UI 変更 / ログイン切れ / レート制限）を疑い、1 本を --article 単体で再現してから再開すること。');
      console.error('  成功分は再公開ハッシュが in-sync 済みなので、原因を直したあと同じ list で再実行すれば続きから進む。');
      break;
    }
    if (articles.length > 1) await sleep(2000);
  }
} finally {
  await ctx.close();
}

console.log(`\n[done] ok=${ok} fail=${fail} skip=${skipped} deferred=${deferred} / ${articles.length}`);
if (TITLE_DRIFTS.length) {
  // ok=N fail=0 を「全部正しくなった」と読ませないための注記。本文だけ直ってタイトルが
  // 古いまま残るのは、読者から最も見える形の未完了（2026-08-13 に 5 本で実発生）。
  console.log(`\n★ タイトルが未更新のまま残った記事 ${TITLE_DRIFTS.length} 件（本文は更新済み）:`);
  for (const d of TITLE_DRIFTS) {
    console.log(`  ${d.noteId}`);
    console.log(`    ライブ: ${d.live}`);
    console.log(`    本文H1: ${d.h1}`);
  }
  console.log('  → 各 article.md の frontmatter に title: を足して再実行する。');
}
if (tocProblems.length) {
  console.error(`[done] ⚠ 目次位置NG（導入分断の疑い・再挿入しても直らず）: ${tocProblems.length} 件 → ${tocProblems.join(', ')}`);
  console.error('       各記事の .tmp/nu-toc-<id>.png を目視し、必要なら手動で目次を最初のh2直前へ移動すること。');
}
process.exit(fail > 0 || tocProblems.length > 0 ? 1 : deferred > 0 ? 3 : 0);
