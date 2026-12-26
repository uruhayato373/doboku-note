#!/usr/bin/env node
/**
 * note-patch-body.mjs — 公開済みの note 記事を、本文を消さずに指定した箇所だけ書き換えて更新する。
 *
 * なぜ要るか: note-update-body は本文を全部消して貼り直すため、原稿に無い PDF 添付のカードが消え、貼り直しに
 * 失敗すると購入者が PDF を受け取れない事故が続いた（2026-07-28・07-31 ほか）。見出しの言い換えのような小さな
 * 修正はここで流し、添付・画像・リンクカード・有料境界・試し読みラインには触らない（lib/note-editor-patch.mjs）。
 *
 * 使い方:
 *   node scripts/note/note-patch-body.mjs --patches .tmp/note-patches/<名前>.json            # 確認だけ（既定・保存しない）
 *   node scripts/note/note-patch-body.mjs --patches <file> --commit [--max 50] [--only <パスの先頭>]
 *   npm run note-patch-body -- --patches <file> --commit
 * 入力: { "items": [{ "article": "content/note/…/article.md", "baseHash": "<直す前の bodyHash>", "afterHash": "<直した後>", "ops": [...] }] }
 *   作るのは scripts/note/note-sync-routine.mjs（原稿の差分から・lib/note-patch-plan.mjs）と
 *   scripts/maint/fix-note-grader-claims.mjs（原稿を直すのと同時に書き出す）。
 * 1 記事の流れ: 著者として API を読む（公開されていない下書きがあれば飛ばす）→ 編集画面を開く → 前提の確認（置き換える文の数が原稿の旧版と同じ）→ 書き換え →
 *   直した所のほかの全ブロックと、添付・画像・埋め込みの数が変わっていないか確認 → 境界を動かさずに「更新する」→ 著者として読んだ API の本文（有料部分を含む）で確かめる。
 *   前提が合わない記事は触らずに飛ばす（理由を結果ファイルに残す）。書き換え後の確認で外れたら保存せずに止める。
 * 台帳: 直す前の原稿が公開ページと同じだった記事（台帳のハッシュ＝baseHash）で、原稿が afterHash のままのときだけ
 *   再公開ハッシュを記録する。それ以外は「未反映」のまま残し、週次の同期に任せる。
 * 結果: .tmp/note-patch-results-<日時>.json か --out のパス（成功・飛ばし・失敗と理由）。
 * exit: 0 = 失敗なし（飛ばしはあってよい）/ 1 = 失敗あり・連続失敗で中断・API に止められた（403・429）/ 2 = ログインのアカウント違い
 * 罠: note の API は短い間に読みすぎると 403 を返す。記事の間を 20 秒空け、403・429 は 1 分おきに 4 回まで読み直す。
 * 罠: 保存したあとに確認で外れた記事は、公開ページが書き換わっている。結果ファイルの failedAfterSave を人が見る。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { launchNoteContext, assertAccountGate } from '../lib/note-browser.mjs';
import { publishLive } from '../lib/note-live-publish.mjs';
import { assertLiveBody, formatLiveIssues } from '../lib/note-live-check.mjs';
import { bodyHash, loadState, recordPublishedHash } from '../lib/note-republish-hash.mjs';
import { alreadyApplied, applyOps, boundarySideProblems, embedList, invariantProblems, liveHtmlProblems, planProblems, readBlocks, readHtmlBlocks, sequenceProblems, snapshotEditor, verifyProblems } from '../lib/note-editor-patch.mjs';
import { clearAborted, readAborted } from '../lib/note-sync-plan.mjs';
import { authorBodyState, strayDraftVerdict } from '../lib/note-draft-guard.mjs';
import { sleep } from '../lib/sleep.mjs';

const args = parseCliArgs({
  patches: { type: 'string' },
  commit: { type: 'boolean' },
  max: { type: 'string' },
  only: { type: 'string' },
  out: { type: 'string' },
  'max-consecutive-fail': { type: 'string' },
}, process.argv.slice(2));
if (!args.patches) { console.error('--patches <file> が要る'); process.exit(2); }
const MAX = Number(args.max || 50);
const MAX_CONSEC = Number(args.maxConsecutiveFail || 3);
const PACE_MS = 20000;

const input = JSON.parse(readFileSync(join(ROOT, args.patches), 'utf8'));
const items = (input.items || []).filter((it) => !args.only || it.article.startsWith(args.only)).slice(0, MAX);
console.log(`[patch] 対象 ${items.length} 記事（入力 ${input.items?.length ?? 0}・上限 ${MAX}）${args.commit ? '' : '・確認だけ（保存しない）'}`);
if (!items.length) { console.log('[patch] 対象 0 件（何もしない）'); process.exit(0); }

function frontmatter(raw) {
  const fm = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
  const f = (k) => (fm.match(new RegExp(`^${k}:\\s*["']?(.*?)["']?\\s*$`, 'm')) || [])[1] || '';
  return { noteId: f('noteId') || (f('noteUrl').match(/\/n\/([0-9a-z]+)/) || [])[1] || '', pricing: f('notePricing') };
}

/**
 * 著者として API を読む（会員限定・有料の部分も入った本文と、公開されていない下書きの有無）。
 * note は短い間に読みすぎると 403・429 を返す（2026-11-28 に 13 本目で公開 API ごと 403 になった）。
 * そのときは待ってから読み直し、それでも読めなければ { blocked: true } を返す。
 */
async function readAsAuthor(noteId, { tries = 4, waitMs = 60000 } = {}) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await ctx.request.get(`https://note.com/api/v3/notes/${noteId}`, { timeout: 30000 });
      if (r.ok()) {
        const d = (await r.json())?.data;
        if (d) return authorBodyState(d);
      } else if (![403, 429].includes(r.status())) return null;
      console.log(`  [api] ${r.status()} → ${waitMs / 1000} 秒待って読み直す（${i + 1}/${tries}）`);
    } catch { /* 通信の一時的な失敗は待って読み直す */ }
    await sleep(waitMs);
  }
  return { blocked: true };
}

/** 直す前の原稿が公開ページと同じで（台帳＝baseHash）、原稿が直した版のまま（afterHash）なら、再公開ハッシュを記録する。 */
function recordIfSynced(it, noteId) {
  const st = loadState();
  const recorded = st.hashes?.[it.article] === it.baseHash && bodyHash(readFileSync(join(ROOT, it.article), 'utf8')) === it.afterHash
    && recordPublishedHash(it.article);
  if (recorded) clearAborted(ROOT, noteId);
  return recorded;
}

async function openEditor(page, noteId) {
  await page.goto(`https://editor.note.com/notes/${noteId}/edit`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector('[contenteditable=true]', { timeout: 30000 });
  await sleep(4000);
}

// 台帳が壊れていたら、ブラウザを開く前に止める（更新したあとで記録できない状態を作らない）。
loadState();
readAborted(ROOT);

const results = { startedAt: new Date().toISOString(), commit: !!args.commit, ok: [], already: [], skipped: [], failed: [], failedAfterSave: [] };
const ctx = await launchNoteContext();
let consec = 0;
try {
  const page = ctx.pages()[0] || (await ctx.newPage());
  const gate = await assertAccountGate(page);
  if (!gate.ok) { console.error('ABORT: アカウントが dobokunote ではない'); process.exit(2); }

  for (const it of items) {
    const raw = readFileSync(join(ROOT, it.article), 'utf8');
    const { noteId, pricing } = frontmatter(raw);
    const isPaid = pricing === 'paid';
    const tag = `[${noteId}]`;
    console.log(`\n${tag} ${it.article.replace('content/note/', '')}`);
    try {
      if (!/^n[0-9a-f]{6,}$/.test(noteId)) { results.skipped.push({ article: it.article, reason: 'noteId が無い（未公開）' }); continue; }
      // 公開されていない下書きがあると、エディタは公開版ではなく下書きを開く。下書きの上で書き換えて「更新する」を
      // 押すと、下書きの中身（全文置換が途中で止まった本文など）が公開される。2026-11-28 に 2 本で、画像やリンク
      // カードが欠けた下書きが残っていた。下書きのある記事は触らない。
      const pre = await readAsAuthor(noteId);
      if (!pre) throw new Error('著者として記事を読めない（ログイン切れ・記事が無い）');
      if (pre.blocked) { console.error(`${tag} note の API に読ませてもらえない（403・429 が続く）→ 残りを流さない`); results.blocked = true; break; }
      const draft = strayDraftVerdict(pre);
      if (!draft.ok) { console.log(`${tag} ${draft.reason} → 触らずに飛ばす`); results.skipped.push({ article: it.article, reason: draft.reason }); consec = 0; continue; }
      if (!liveHtmlProblems(it.ops, pre.body).length) {
        const rec = recordIfSynced(it, noteId);
        console.log(`${tag} 公開本文はすでに直っている → 飛ばす${rec ? '（再公開ハッシュを記録）' : ''}`);
        results.already.push({ article: it.article, recorded: rec }); consec = 0; continue;
      }
      await openEditor(page, noteId);
      const blocks = await readBlocks(page);
      if (!blocks.length) throw new Error('エディタの本文を読めない');
      if (alreadyApplied(it.ops, blocks)) { console.log(`${tag} すでに反映済み → 飛ばす`); results.already.push({ article: it.article }); consec = 0; continue; }
      const planBad = planProblems(it.ops, blocks);
      if (planBad.length) { console.log(`${tag} 前提が合わない → 触らずに飛ばす: ${planBad.join(' / ')}`); results.skipped.push({ article: it.article, reason: planBad.join(' / ') }); consec = 0; continue; }
      if (!args.commit) { console.log(`${tag} 確認 OK（--commit で書き換える）`); results.ok.push({ article: it.article, dryRun: true }); continue; }

      const before = await snapshotEditor(page);
      const applied = await applyOps(page, it.ops, { tag });
      if (!applied.ok) throw new Error(`書き換えられない: ${applied.reason}`);
      await sleep(1500);
      const after = await snapshotEditor(page);
      const edited = await readBlocks(page);
      const bad = [...verifyProblems(it.ops, edited), ...sequenceProblems(it.ops, blocks, edited), ...invariantProblems(before, after)];
      if (bad.length) throw new Error(`書き換え後の確認で外れた（保存しない）: ${bad.join(' / ')}`);

      if (!(await publishLive(page, noteId, undefined, isPaid, { preserveLines: true, screenshotPrefix: 'np' }))) throw new Error('「更新する」まで進めない（保存していない可能性が高い。スクショ .tmp/np-*）');

      // 公開された版を、著者として読んだ API の本文（有料部分を含む）で確かめる。編集画面は開き直さない
      // （公開の直後に開き直すと、公開版と同じ中身の下書きが残り、次の部分更新が飛ばされる。2026-12-25）
      await sleep(5000);
      const postBad = [];
      const post = await readAsAuthor(noteId);
      if (!post) postBad.push('更新後に著者として記事を読めない');
      else if (post.blocked) {
        console.error(`${tag} 保存した。書き換えは編集画面で確かめたが、API が 403・429 のため公開本文は確かめていない → 残りを流さない`);
        results.unverified = [...(results.unverified || []), { article: it.article, noteId }];
        break;
      } else {
        postBad.push(...liveHtmlProblems(it.ops, post.body));
        postBad.push(...sequenceProblems(it.ops, await readHtmlBlocks(page, pre.body), await readHtmlBlocks(page, post.body)));
        if (post.hasDraft !== false) postBad.push(post.hasDraft ? '更新後も下書きが残っている' : '更新後の下書きの有無が API の応答に無い');
        if (post.separator !== pre.separator) postBad.push('有料境界のブロックが変わった');
        postBad.push(...boundarySideProblems(it.ops, post.body, post.separator));
        const a = embedList(pre.body); const b = embedList(post.body);
        if (a.join('|') !== b.join('|')) postBad.push(`公開本文の添付・画像・リンクカードが変わった（${a.length} → ${b.length} 件）`);
      }
      const chk = await assertLiveBody(noteId, { paid: isPaid });
      if (!chk.fetchError && !chk.ok) postBad.push(`公開本文の検査: ${formatLiveIssues(chk, null)}`);
      if (postBad.length) {
        console.error(`${tag} FAIL（保存後）: ${postBad.join(' / ')}`);
        results.failedAfterSave.push({ article: it.article, noteId, reason: postBad.join(' / ') });
        break; // 保存後の外れは系統的な原因を疑い、残りを流さない
      }
      const recorded = recordIfSynced(it, noteId);
      console.log(`${tag} OK（添付 ${after.attachments.length}・画像 ${after.images}・埋め込み ${after.embeds} は変わらず）${recorded ? '・再公開ハッシュを記録' : '・台帳は未反映のまま（直す前から未反映の変更がある）'}`);
      results.ok.push({ article: it.article, noteId, recorded: !!recorded });
      consec = 0;
      await sleep(PACE_MS); // API を読みすぎないよう、記事の間を空ける
    } catch (e) {
      console.error(`${tag} FAIL: ${e.message.split('\n')[0]}`);
      results.failed.push({ article: it.article, noteId, reason: e.message.split('\n')[0] });
      if (++consec >= MAX_CONSEC) { console.error(`[ABORT] ${MAX_CONSEC} 本続けて失敗したので残りを流さない`); break; }
    }
  }
} finally {
  await ctx.close().catch(() => {});
  mkdirSync(join(ROOT, '.tmp'), { recursive: true });
  const out = join(ROOT, args.out || `.tmp/note-patch-results-${results.startedAt.replace(/[:.]/g, '-')}.json`);
  writeFileSync(out, JSON.stringify(results, null, 2) + '\n');
  console.log(`\n[patch] 成功 ${results.ok.length}・反映済み ${results.already.length}・飛ばし ${results.skipped.length}・失敗 ${results.failed.length}・保存後の失敗 ${results.failedAfterSave.length}・保存後に API で未確認 ${(results.unverified || []).length}${results.blocked ? '・API に止められて中断' : ''}（${out.replace(ROOT + '/', '')}）`);
}
process.exit(results.failed.length || results.failedAfterSave.length || results.blocked || results.unverified?.length ? 1 : 0);
