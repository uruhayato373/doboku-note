#!/usr/bin/env node
/**
 * note-article-price-sweep.mjs
 * ---------------------------------------------------------------------------
 * 複数マガジンの収録記事（単品）の価格を一括変更する Playwright スクリプト。
 * note-edit-magazine.mjs の --articles ロジックを独立化・拡張。
 *
 * 有料境界（2026-11-30 に統一）: 価格を変える保存では、note が有料境界を引き直さず先頭側へずらすことがある
 *   （2026-07-24 に 58 本・2026-11-30 に 535 本中 1 本）。有料記事は全部、原稿の paidBoundary に境界の位置を持つ
 *   （check-note-price-consistency の L0 が止める）。価格を変えたあとは [6] で全記事の無料プレビューを公開 API で確かめ、
 *   足りない記事だけ note-reanchor-boundary.mjs で原稿の位置へ付け直し、もう一度確かめる。直らなければ exit 1。
 *
 * 設計: 「システム Chrome（channel:'chrome'）＋永続プロファイル」方式。
 *   初回のみ手動ログイン（`npm run note-edit-session` で実施）→ セッション永続化済み前提。
 *
 * 安全弁:
 *   1. 既定は dry-run（変更プレビューのみ）
 *   2. note API で対象記事を事前列挙し、現価格と変更後価格を表示
 *   3. --commit で実変更
 *   4. 変更後 note API で実体検証
 *
 * 使い方:
 *   # 建設部門マガジン（BK系）の全記事を ¥780 に
 *   node scripts/note/note-article-price-sweep.mjs --magazines m0f3bc3933454,m9e825cfd8348,... --price 780
 *
 *   # note-magazines.ts から pe-construction-* の published:true を自動抽出
 *   node scripts/note/note-article-price-sweep.mjs --pattern pe-construction --price 780
 *
 *   # 実変更
 *   node scripts/note/note-article-price-sweep.mjs --pattern pe-construction --price 780 --commit
 *
 * ---------------------------------------------------------------------------
 */
import { readFileSync } from 'node:fs';
import { listAttachedFiles } from '../lib/note-attach.mjs';
import { evaluatePostSaveGate, evaluatePreSaveGate, expectationsByNoteId, recordAttachmentLoss } from '../lib/note-attachments.mjs';
import { join } from 'node:path';
import { assertAccountGate, launchNoteContext } from '../lib/note-browser.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { curlJson as apiCurlJson } from '../lib/note-api.mjs';
import { assertLiveBody, expectedFreePreviewMin } from '../lib/note-live-check.mjs';
import { walkArticles, articleNoteId, frontmatterValue } from '../lib/note-attachments.mjs';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { requireNoStrayDraft } from '../lib/note-draft-guard.mjs';


// ---- args ----
const argv = process.argv.slice(2);
const getArg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const MAGAZINES_ARG = getArg('--magazines'); // comma-separated keys
const PATTERN = getArg('--pattern');          // note-magazines.ts の id パターン
const PRICE = getArg('--price');
const EXCLUDE = (getArg('--exclude') || '').split(',').map((s) => s.trim()).filter(Boolean); // 除外する note key（序章/無料リード等の保護）
const NOTES_ARG = (getArg('--notes') || '').split(',').map((s) => s.trim()).filter(Boolean); // マガジン非所属の単独 note key（計算問題等）
const COMMIT = argv.includes('--commit');

if (!PRICE || (!MAGAZINES_ARG && !PATTERN && !NOTES_ARG.length)) {
  console.error(`使い方:
  node scripts/note/note-article-price-sweep.mjs --magazines <key1,key2,...> --price <price> [--commit]
  node scripts/note/note-article-price-sweep.mjs --pattern <id-pattern> --price <price> [--commit]
  node scripts/note/note-article-price-sweep.mjs --notes <key1,key2,...> --price <price> [--commit]  # マガジン非所属の単独note
  共通オプション: [--exclude <key1,key2,...>]  # 序章/無料リード等を除外（--magazines/--pattern で全記事を掴むため保護用）

例:
  # 建設部門マガジンを ¥780 に（dry-run）
  node scripts/note/note-article-price-sweep.mjs --pattern pe-construction --price 780

  # 実変更
  node scripts/note/note-article-price-sweep.mjs --pattern pe-construction --price 780 --commit
`);
  process.exit(64);
}

// ---- note API helper ----
// note API の取得は lib/note-api.mjs の curlJson に集約（DN-0694）。ここは「JSON か null」の従来の形に合わせる薄い包み
const curlJson = (url) => apiCurlJson(url).json;

function articleNotes(key) {
  const out = [];
  for (let p = 1; p <= 20; p++) {
    const d = curlJson(`https://note.com/api/v1/magazines/${key}/notes?page=${p}`);
    const notes = d?.data?.notes ?? [];
    if (notes.length === 0) break;
    out.push(...notes.map((n) => ({ key: n.key, name: n.name, price: n.price ?? 0, magazineKey: key })));
    if (d?.data?.isLastPage) break;
  }
  return out;
}

// ---- マガジンキー解決 ----
let magazineKeys = [];

if (MAGAZINES_ARG) {
  magazineKeys = MAGAZINES_ARG.split(',').map((k) => k.trim()).filter(Boolean);
} else if (PATTERN) {
  // note-magazines.ts から id パターンでフィルタ
  const tsPath = join(ROOT, 'src/lib/note-magazines.ts');
  const ts = readFileSync(tsPath, 'utf-8');
  // 各エントリを抽出（'key': { ... }, の形式）
  const entryRe = new RegExp(`'(${PATTERN}[^']*)':\\s*\\{([^}]+)\\}`, 'g');
  let m;
  while ((m = entryRe.exec(ts))) {
    const id = m[1];
    const body = m[2];
    // published: true と noteUrl 両方があるか確認
    const hasPublished = /published:\s*true/.test(body);
    const noteUrlMatch = body.match(/noteUrl:\s*['"]https:\/\/note\.com\/[^/]+\/m\/([a-z0-9]+)['"]/);
    if (hasPublished && noteUrlMatch) {
      magazineKeys.push(noteUrlMatch[1]);
      console.log(`  ✓ ${id} → ${noteUrlMatch[1]}`);
    }
  }
  console.log(`[pattern] "${PATTERN}" にマッチ: ${magazineKeys.length} マガジン`);
}

if (magazineKeys.length === 0 && NOTES_ARG.length === 0) {
  console.error('対象マガジンが見つかりません');
  process.exit(1);
}

// ---- 対象記事を列挙 ----
console.log(`\n[1] 対象記事を列挙（${magazineKeys.length} マガジン）`);
const allArticles = [];
for (const k of magazineKeys) {
  const notes = articleNotes(k);
  console.log(`  ${k}: ${notes.length} 記事`);
  allArticles.push(...notes);
}

if (EXCLUDE.length) {
  const before = allArticles.length;
  const excluded = allArticles.filter((a) => EXCLUDE.includes(a.key));
  for (const a of excluded) console.log(`  [除外] ${a.key} "${a.name.slice(0, 36)}"`);
  for (let i = allArticles.length - 1; i >= 0; i--) if (EXCLUDE.includes(allArticles[i].key)) allArticles.splice(i, 1);
  console.log(`  除外 ${before - allArticles.length} 件 → 対象 ${allArticles.length} 件`);
}

// ---- マガジン非所属の単独 note を追加 ----
if (NOTES_ARG.length) {
  for (const key of NOTES_ARG) {
    if (allArticles.some((a) => a.key === key)) continue; // マガジン経由で既出ならスキップ
    const d = curlJson(`https://note.com/api/v3/notes/${key}`);
    const price = d?.data?.price ?? null;
    const name = d?.data?.name ?? '(単独note)';
    allArticles.push({ key, name, price: price ?? -1, magazineKey: null }); // price不明は-1で必ず変更対象に
    console.log(`  [単独] ${key}: ¥${price ?? '?'} "${String(name).slice(0, 36)}"`);
  }
}

const toChange = allArticles.filter((a) => String(a.price) !== PRICE);
const alreadyOk = allArticles.filter((a) => String(a.price) === PRICE);

console.log(`\n[2] 価格変更対象`);
console.log(`  全記事: ${allArticles.length}`);
console.log(`  既に ¥${PRICE}: ${alreadyOk.length} (skip)`);
console.log(`  変更対象: ${toChange.length}`);

if (toChange.length === 0) {
  console.log('\n全て既に目標価格です。終了。');
  process.exit(0);
}

// ---- 変更対象を表示 ----
console.log(`\n[3] 変更内容プレビュー`);
for (const a of toChange.slice(0, 20)) {
  console.log(`  ${a.key}: ¥${a.price} → ¥${PRICE}  "${a.name.slice(0, 40)}"`);
}
if (toChange.length > 20) console.log(`  ... 他 ${toChange.length - 20} 件`);

if (!COMMIT) {
  console.log(`\n[dry-run] --commit を付けると実変更します。`);
  process.exit(0);
}

// ---- Playwright で価格変更 ----
console.log(`\n[4] 価格変更を実行（${toChange.length} 件）`);

const ctx = await launchNoteContext();
const page = ctx.pages()[0] || (await ctx.newPage());
// 別アカウントのまま書き込まない（DN-1009）。設定画面で note のアカウント名が確かめられなければ何もせず止まる
const accountGate = await assertAccountGate(page);
if (!accountGate.ok) {
  console.error('ABORT: note のアカウントを確かめられなかった（別アカウントか未ログイン）。何も変更していない');
  await ctx.close();
  process.exit(2);
}

// 添付（配布 PDF）の期待値。価格変更は本文へ触らないが、**壊れた状態のエディタのまま「更新する」を
// 押すと添付ごと保存される**（2026-09-05 nded084d4f646＝同日の価格一括変更でこの記事だけ
// net::ERR_ABORTED になった直後に添付が消えた）。保存の前後で期待値と実測を突き合わせる。
const EXPECT = expectationsByNoteId({ root: ROOT });

let success = 0, failed = 0;
const errors = [];

try {
  for (const a of toChange) {
    try {
      const expectedPdfCount = (EXPECT.get(a.key)?.expected || []).length;

      // 記事編集画面を開く。遷移失敗（net::ERR_ABORTED 等）はリトライし、**開けないまま保存へ進まない**。
      await requireNoStrayDraft(ctx, a.key);
      let opened = false;
      for (let attempt = 1; attempt <= 3 && !opened; attempt++) {
        try {
          await page.goto(`https://editor.note.com/notes/${a.key}/edit/`, { waitUntil: 'networkidle', timeout: 45000 });
          await page.waitForSelector('[contenteditable=true]', { timeout: 30000 });
          opened = true;
        } catch (e) {
          console.log(`    goto 失敗 ${attempt}/3: ${String(e).split('\n')[0].slice(0, 60)}`);
          await page.waitForTimeout(3000);
        }
      }
      if (!opened) throw new Error('エディタを開けない（3回失敗）→ 保存に進まない');
      await page.waitForTimeout(2500);

      // 保存前ゲート: 添付が期待を下回るエディタを「正」として上書きしない
      const attachedBefore = await listAttachedFiles(page);
      const pre = evaluatePreSaveGate({ expected: expectedPdfCount, before: attachedBefore.length });
      if (!pre.ok) {
        recordAttachmentLoss({ root: ROOT, noteId: a.key, reason: `価格変更を中止: ${pre.reason}`, dropped: EXPECT.get(a.key)?.expected || [] });
        throw new Error(`${pre.reason} → 保存せず skip（.claude/state/note-attachment-loss.json へ記録）`);
      }
      if (expectedPdfCount > 0) console.log(`    [attach] ${pre.reason}`);

      // 「公開に進む」をクリック
      const nextBtn = page.locator('button:has-text("公開に進む")').first();
      if (await nextBtn.count() === 0) { throw new Error('公開に進む ボタン未検出'); }
      await nextBtn.click();
      await page.waitForURL(/\/publish\/?$/, { timeout: 30000 }).catch(() => {});

      // 価格入力欄を待つ（2026-07-28: 固定 3s sleep では販売設定の描画に間に合わず
      // 「価格入力欄 未検出」で全件失敗した。DOM 実査で input#price は存在＝待ち不足が原因）
      const priceInput = page.locator('input#price, input[placeholder="300"]').first();
      try {
        await priceInput.waitFor({ state: 'visible', timeout: 30000 });
      } catch { throw new Error('価格入力欄 未検出（30s 待機後）'); }

      // 価格をクリア＆入力（既存値の全選択は OS 依存: Mac=Meta+A / その他=Control+A）
      await priceInput.click();
      const selectAll = process.platform === 'darwin' ? 'Meta+A' : 'Control+A';
      await page.keyboard.press(selectAll);
      await page.keyboard.press('Backspace');
      await page.waitForTimeout(150);
      // 念のため triple-click でも全選択してから入力（既存桁の残留＝78000化を防ぐ）
      await priceInput.click({ clickCount: 3 });
      await priceInput.pressSequentially(PRICE, { delay: 60 });
      await page.waitForTimeout(300);

      // 入力値を確認
      const inputVal = await priceInput.inputValue();
      if (inputVal.trim() !== PRICE) { throw new Error(`価格入力失敗: ${inputVal}`); }

      // 有料エリア設定をクリック（公開済み記事の更新に必要）
      const areaBtn = page.locator('button:has-text("有料エリア設定")').first();
      if (await areaBtn.count()) {
        await areaBtn.click();
        await page.waitForTimeout(2500);
      }

      // 更新するボタンをクリック（描画待ちは固定 sleep でなく明示待機・上記と同根）
      const updateBtn = page.locator('button:has-text("更新する")').first();
      try {
        await updateBtn.waitFor({ state: 'visible', timeout: 30000 });
      } catch { throw new Error('更新ボタン 未検出（30s 待機後）'); }
      if (await updateBtn.isDisabled()) { throw new Error('更新ボタン 無効'); }
      await updateBtn.click();
      await page.waitForTimeout(4500);

      // 保存後照合: 「更新する」後は記事ページへ遷移するため、その DOM で数えると常に 0 になる。
      // エディタを開き直して保存済みの実体を数える。
      if (expectedPdfCount > 0) {
        await page.goto(`https://editor.note.com/notes/${a.key}/edit/`, { waitUntil: 'domcontentloaded', timeout: 45000 }).catch(() => {});
        await page.waitForSelector('[contenteditable=true]', { timeout: 30000 }).catch(() => {});
        await page.waitForTimeout(3000);
        const attachedAfter = await listAttachedFiles(page);
        const post = evaluatePostSaveGate({ before: attachedBefore.length, after: attachedAfter.length });
        if (!post.ok) {
          recordAttachmentLoss({ root: ROOT, noteId: a.key, reason: `価格変更後に ${post.reason}`, dropped: EXPECT.get(a.key)?.expected || [] });
          console.log(`  ⚠ ${a.key}: ${post.reason} → .claude/state/note-attachment-loss.json へ記録（要再添付）`);
        }
      }

      console.log(`  ✓ ${a.key}: ¥${a.price} → ¥${PRICE}`);
      success++;
    } catch (e) {
      console.log(`  ✗ ${a.key}: ${String(e).split('\n')[0].slice(0, 60)}`);
      errors.push({ key: a.key, error: String(e).split('\n')[0] });
      failed++;
    }
  }
} finally {
  await ctx.close();
}

// ---- 検証 ----
console.log(`\n[5] 変更後検証`);
let verified = 0, notVerified = 0;
for (const a of toChange) {
  // 再取得して価格確認（単独note は単記事APIで確認）
  let updated;
  if (a.magazineKey) {
    updated = articleNotes(a.magazineKey).find((n) => n.key === a.key);
  } else {
    const d = curlJson(`https://note.com/api/v3/notes/${a.key}`);
    updated = d?.data ? { key: a.key, price: d.data.price } : undefined;
  }
  if (updated && String(updated.price) === PRICE) {
    verified++;
  } else {
    notVerified++;
    console.log(`  ⚠ ${a.key}: 期待¥${PRICE} / 実際¥${updated?.price ?? '?'}`);
  }
}

// ---- 有料境界の確認と付け直し（2026-11-30）----
// 保存した記事の無料プレビューが、原稿の境界より前の本文量から決めた下限を下回れば境界がずれている。
console.log(`\n[6] 有料境界の確認`);
const saved = toChange.filter((a) => !errors.some((e) => e.key === a.key));
const srcById = new Map();
for (const file of walkArticles(join(ROOT, 'content/note'))) {
  const raw = readFileSync(file, 'utf8');
  const id = articleNoteId(raw);
  if (id) srcById.set(id, { rel: file.slice(ROOT.length + 1).replaceAll('\\', '/'), raw });
}
async function boundaryShort(a) {
  const src = srcById.get(a.key);
  if (!src || frontmatterValue(src.raw, 'notePricing') !== 'paid') return { skip: true };
  const body = src.raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
  const min = expectedFreePreviewMin(body, frontmatterValue(src.raw, 'paidBoundary'));
  const r = await assertLiveBody(a.key, { paid: true, minFreeChars: min });
  if (r.fetchError || r.unmeasurable) return { unmeasured: true };
  return { short: r.freeShort, rel: src.rel, chars: r.freeChars, min };
}
let boundaryChecked = 0, boundaryUnmeasured = 0;
const shortList = [];
for (const a of saved) {
  const r = await boundaryShort(a);
  if (r.skip) continue;
  if (r.unmeasured) { boundaryUnmeasured++; continue; }
  boundaryChecked++;
  if (r.short) { shortList.push({ a, ...r }); console.log(`  ⚠ ${a.key}: 無料プレビュー ${r.chars} 字（下限 ${r.min} 字）`); }
}
let stillShort = shortList.length;
if (shortList.length) {
  mkdirSync(join(ROOT, '.tmp'), { recursive: true });
  const listFile = join(ROOT, '.tmp', 'price-sweep-reanchor.txt');
  writeFileSync(listFile, shortList.map((x) => x.rel).join('\n') + '\n');
  console.log(`  境界がずれた ${shortList.length} 本を note-reanchor-boundary で付け直す`);
  spawnSync(process.execPath, [join(ROOT, 'scripts/note/note-reanchor-boundary.mjs'), '--list', listFile, '--commit'], { cwd: ROOT, stdio: 'inherit' });
  stillShort = 0;
  for (const x of shortList) {
    const r = await boundaryShort(x.a);
    if (r.unmeasured || r.short) { stillShort++; console.log(`  ✗ ${x.a.key}: 付け直した後も無料プレビューが足りない`); }
  }
}
console.log(`  有料記事 ${boundaryChecked} 本を確かめた / 取得できず ${boundaryUnmeasured} 本 / ずれ ${shortList.length} 本・付け直し後も残る ${stillShort} 本`);

console.log(`\n[結果]`);
console.log(`  成功: ${success} / 失敗: ${failed}`);
console.log(`  検証OK: ${verified} / 検証NG: ${notVerified}`);

if (errors.length) {
  console.log(`\n[エラー詳細]`);
  for (const e of errors) {
    console.log(`  ${e.key}: ${e.error}`);
  }
}

process.exit(failed > 0 || notVerified > 0 || stillShort > 0 || boundaryUnmeasured > 0 ? 1 : 0);
