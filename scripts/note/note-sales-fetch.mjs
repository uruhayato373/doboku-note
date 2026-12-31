#!/usr/bin/env node
// npm run note-sales-fetch — note 売上履歴（購入者の ID を含む）を read-only 取得→検算OKでdata/note/sales.jsonの当月を差し替え（--month YYYY-MM --commit・ログイン要・DN-0018）。パスワード再確認は資格情報 `doboku-note-auth-note`（CI は Secrets）で 1 回だけ自動で通す。`--no-auto-reauth` で人が通す。失敗印 `metadata/note.reauth-failed` は確認後に人が消す。前月の売上は note が翌月 2 日に確定するまで集計中で、その間は exit 8（PENDING・書き込みなし）

import { resolveProfileDir } from '../lib/playwright-auth-profile.mjs';
/**
 * note-sales-fetch.mjs
 * ---------------------------------------------------------------------------
 * note の「販売履歴」`/sitesettings/purchasers`（明細）と「売上管理」`/sitesettings/salesmanage`
 * （月次総額）を Playwright read-only で取得し、`data/note/sales.json` の
 * 該当月を差し替える（DN-0018）。
 *
 * 背景: 手動転記は「やった月」と「やらなかった月」が外から区別できず、2026-07 は
 * note 実績 145 件 ¥275,140 に対しログ 23 件 ¥49,660（18%）しか入らないまま気づかれなかった
 * （`sales-summary` は入っている分を正しく足すので緑のまま）。取得と検算を自動化する。
 * 詳細 → .claude/knowledge/reference/sales-tracking.md「取得と検算」
 *
 * **パスワード再確認は資格情報で 1 回だけ通す**（scripts/lib/note-reauth.mjs。手元は Mac キーチェーン／
 * Windows 資格情報マネージャーの doboku-note-auth-note）。
 * 未登録・失敗印あり・通らないときは ABORT して人へ引き継ぐ（--no-auto-reauth で常に人が通す）。
 * エージェントはこの自動入力を走らせない（パスワード入力はエージェントの禁止行為。実行はオーナーと土曜の Mac 収集）。
 * 認証後の Cookie は永続プロファイルに残るため、一度通せば以後のバッチ実行では再確認は出ない（2026-08-17 実測）。
 *
 * **検算に通らなければ 1 バイトも書かない**: 明細合計と「売上管理」の月次表示額が一致するまで
 * exit 2。一致したら、その月は追記ではなく差し替える（部分手入力への追記は重複を生む）。
 * 前月の売上が note 側でまだ集計中（翌月 2 日に確定）なら exit 8（PENDING・書き込みなし）で止める。
 *
 * productId 解決は scripts/lib/sales-normalize.mjs（純関数・テスト済み）に委譲する。
 * マガジンは src/lib/note-magazines.ts の noteTitle（販売履歴に出る note 上のマガジン名）・title・shortTitle と一致すれば解決、
 * カタログに無い単品記事は手当表（SINGLE_ARTICLE_TITLE_RULES）か既存ログの同名で解決し、
 * どちらにも無い初出の題名は誤推定を避けて article:unknown-{date}-{index} に保留し、人手確認へ回す。
 *
 * 使い方:
 *   node scripts/note/note-sales-fetch.mjs                      # 当月・dry-run（既定・安全）
 *   node scripts/note/note-sales-fetch.mjs --month 2026-07       # 指定月・dry-run
 *   node scripts/note/note-sales-fetch.mjs --month 2026-07 --commit  # 検算OK後に data/note/sales.json を差し替え
 *
 * 実行はローカル（note ログイン済みプロファイルのある Mac/Windows）限定。
 *
 * **ライブ校正の記録（2026-09-13・Mac 実機で 2026-09 を取得し検算 0 差で書き込み）**:
 *   販売履歴の年/月 <select> は 0=年/1=月 で確定。「もっとみる」は button 名で確定。
 *   売上管理ページには <select> が無く、当月は「今月の売上 … 総額 ¥N」、過去月は
 *   「処理済みの売上」表の行から読む（旧実装は説明文の「1,000円以上」を拾って必ず不一致だった）。
 *   メンバーシップ会費は価格が「1,480円 / 月」・接頭辞「メンバーシップ・」が別要素になることがある。
 *   カタログの単品記事（noteUrl が /n/）は `article:<id>`・type=article で書く（sales-tracking.md）。
 *   selector が見つからなければ ABORT して人へ引き継ぐ（fail-closed）。
 *   売上ページはパスワード再確認が要る領域。出たら資格情報で 1 回だけ通し、通らなければ人が headed ブラウザで通す。
 * ---------------------------------------------------------------------------
 */
import { chromium } from 'playwright';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { resolveKnownSaleEntry, resolveSaleEntry, reconcileTotal, canonicalizeProductId, emptyDetailVerdict, publishedUnresolved } from '../lib/sales-normalize.mjs';
import { bankArticleIndex } from '../lib/note-bank-articles.mjs';
import { publishedArticleIndex } from '../lib/note-published-product-ids.mjs';
import { catalogMagazines } from '../lib/sales-mapping.mjs';
import { leanContextOptions } from '../lib/playwright-launch.mjs';
import { describeReauthResult, isNoteReauthPage, noteReauthMarkPath, passNoteReauth } from '../lib/note-reauth.mjs';
import { isNoteMonthFinalized, isNoteSalesAggregating, noteSalesPendingMessage, parseNoteSalesDetail } from '../lib/net-receipts.mjs';
import { jst } from '../lib/business-direction.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { jstMonth, todayJst } from '../lib/jst-date.mjs';
import { writeDataset } from '../lib/dataset-write.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { sleep } from '../lib/sleep.mjs';
import { attachNoteBuyers, fetchNoteBuyersInPage, toNoteBuyerRows } from '../lib/note-buyers.mjs';

const PROFILE = resolveProfileDir('note', { cwd: ROOT, repoRoot: ROOT });
const SALES_LOG = join(ROOT, datasetPath('note.sales'));
const NAME = 'note-sales-fetch';

const argv = process.argv.slice(2);
const getArg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const COMMIT = argv.includes('--commit');
const NO_AUTO_REAUTH = argv.includes('--no-auto-reauth');

const now = new Date();
const MONTH_ARG = getArg('--month') || jstMonth(now);
if (!/^\d{4}-\d{2}$/.test(MONTH_ARG)) {
  console.error(`${NAME}: --month は YYYY-MM 形式で指定する（例: 2026-07）`);
  process.exit(1);
}
const [YEAR, MONTH] = MONTH_ARG.split('-');


// 前月指定の年/月 <select> を変えると販売履歴ページが読み込み直される。その途中で page.evaluate を
// 呼ぶと「Execution context was destroyed」で落ちていた（2026-10-02 CI・前月だけ失敗・当月は既定値の
// まま再読み込みが起きず成功・DN-0512）。読み込みの完了を待つ／遷移で消えた評価だけ取り直す。
async function settle(page) {
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
}
async function evaluateStable(page, fn, arg) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await page.evaluate(fn, arg);
    } catch (e) {
      if (attempt >= 3 || !/Execution context was destroyed|navigation/i.test(String(e?.message))) throw e;
      await settle(page);
      await sleep(1500);
    }
  }
}

/** note-magazines.ts を静的パースして {id, title, shortTitle, noteTitle, single} の配列を返す（パースは sales-mapping.mjs・テスト済み）。 */
function loadMagazines() {
  return catalogMagazines(readFileSync(join(ROOT, 'src/lib/note-magazines.ts'), 'utf8'));
}

console.log(`=== ${NAME}: ${MONTH_ARG} / mode=${COMMIT ? 'COMMIT(sales.json差し替え)' : 'DRY-RUN(書き込みなし)'} ===`);

const ctx = await chromium.launchPersistentContext(PROFILE, leanContextOptions({
  headless: false,
  channel: 'chrome',
  ignoreHTTPSErrors: true,
  viewport: { width: 1366, height: 1000 },
  args: ['--disable-blink-features=AutomationControlled'],
}));

try {
  const page = ctx.pages()[0] || (await ctx.newPage());

  // 1. account ゲート（他 note-*.mjs と同じ）
  await page.goto('https://note.com/settings/account', { waitUntil: 'domcontentloaded', timeout: 60000 });
  let acct = false;
  for (let i = 0; i < 10; i++) {
    await sleep(2000);
    if (/dobokunote/.test(await page.evaluate(() => document.body.innerText || ''))) { acct = true; break; }
  }
  if (!acct) { console.error('ABORT: account != dobokunote'); await ctx.close(); process.exit(2); }
  console.log('[1] account gate OK (dobokunote)');

  // 2. 販売履歴（明細）
  await page.goto('https://note.com/sitesettings/purchasers', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(2000);

  // パスワード再確認は資格情報で 1 回だけ通す（--no-auto-reauth で従来どおり人が通す）
  const reauth = NO_AUTO_REAUTH ? { status: 'disabled' } : await passNoteReauth(page, { markPath: noteReauthMarkPath({ cwd: ROOT, repoRoot: ROOT }) });
  if (reauth.status === 'ok') {
    console.log('[1b] パスワード再確認を資格情報で通した');
    await page.goto('https://note.com/sitesettings/purchasers', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(2000);
  }
  if (await isNoteReauthPage(page)) {
    console.error(`ABORT: パスワード再確認画面が出ている（${describeReauthResult(reauth)}）`);
    console.error('  人が通すなら、ブラウザ上でパスワードを入力してから再実行する（Cookie は永続プロファイルに残る）');
    await ctx.close();
    process.exit(3);
  }

  const selects = page.locator('select');
  const selectCount = await selects.count();
  if (selectCount < 2) {
    console.error(`ABORT: 月フィルタの <select> が見つからない（検出 ${selectCount} 件・要 2 件以上）。DOM 変更の疑い`);
    await ctx.close();
    process.exit(4);
  }
  // 文書化された想定: 0=年 / 1=月。ライブで違えば ABORT する（誤った月を書き込むより安全）。
  try {
    await selects.nth(0).selectOption({ label: `${YEAR}年` });
    await settle(page);
    await selects.nth(1).selectOption({ label: `${Number(MONTH)}月` });
    await settle(page);
  } catch (e) {
    console.error(`ABORT: 年/月セレクタの選択に失敗（${e.message}）。<select> の並びが想定と違う可能性`);
    await ctx.close();
    process.exit(4);
  }
  await sleep(1500);
  // 選択が効いたかを読み戻す（再読み込みで既定の当月へ戻っていたら、誤った月を書く前に止める）
  const chosen = await evaluateStable(page, () => Array.from(document.querySelectorAll('select')).slice(0, 2).map((s) => s.options[s.selectedIndex]?.text?.trim() ?? ''));
  if (chosen[0] !== `${YEAR}年` || chosen[1] !== `${Number(MONTH)}月`) {
    console.error(`ABORT: 年/月の選択が反映されていない（表示 ${chosen.join('/')}・要求 ${YEAR}年/${Number(MONTH)}月）`);
    await ctx.close();
    process.exit(4);
  }

  // 「もっとみる」を尽きるまでクリック（明細が尽きたら消える/disabled になる想定）
  let clicks = 0;
  const moreBtn = page.getByRole('button', { name: /もっとみる/ });
  while (await moreBtn.count() && (await moreBtn.first().isVisible().catch(() => false))) {
    try {
      await moreBtn.first().click({ timeout: 5000 });
      clicks++;
      await sleep(1200);
    } catch {
      break;
    }
    if (clicks > 200) { // 異常な暴走防止（1日100件想定なら数十クリックで尽きるはず）
      console.error('ABORT: 「もっとみる」クリックが 200 回を超えた。無限ループの疑い');
      await ctx.close();
      process.exit(5);
    }
  }
  console.log(`[2] 「もっとみる」${clicks} 回クリック`);

  // 明細行を抽出。行の正確なマークアップは未確認のため、価格表記（円）を手がかりに
  // 直近のタイトル・日付テキストを拾う緩い抽出にする。0 件は「取得失敗」として扱う。
  const rawRows = await evaluateStable(page, () => {
    const priceRe = /^[\d,]+円(?:\s*\/\s*月)?$/; // メンバーシップ会費は「1,480円 / 月」（2026-09-13 実 DOM）
    const dateRe = /^\d{4}年\d{1,2}月\d{1,2}日/;
    const nodes = Array.from(document.querySelectorAll('body *')).filter(
      (el) => el.children.length === 0 && el.innerText && el.innerText.trim()
    );
    const texts = nodes.map((el) => el.innerText.trim());
    const rows = [];
    for (let i = 0; i < texts.length; i++) {
      if (priceRe.test(texts[i])) {
        // 価格の直前を遡ってタイトルと日付を推定する
        let date = null, title = null;
        for (let j = i - 1; j >= Math.max(0, i - 6); j--) {
          if (!date && dateRe.test(texts[j])) { date = texts[j]; continue; }
          if (date && !title && texts[j] && texts[j] !== '返信する' && !/^(?:記事購入|マガジン|メンバーシップ)[・･]?$/.test(texts[j])) { title = texts[j]; break; }
        }
        if (date && title) rows.push({ title, date, priceText: texts[i] });
      }
    }
    return rows;
  });

  // 明細 0 行は、売上管理の総額を読んでから止めるか決める（販売の無い月は正常・DN-1355）
  console.log(`[3] 明細 ${rawRows.length} 件を抽出`);

  // 購入者の ID（note.com/<ID>）は販売履歴ページが読む API から取る（2026-12-19・ID だけ残す・scripts/lib/note-buyers.mjs）。
  // 読めなくても販売の記録は止めない（buyerId が付かない行は欠測として件数を出す）
  const buyerApi = await evaluateStable(page, fetchNoteBuyersInPage, `${YEAR}${MONTH}`).catch((e) => ({ ok: false, error: e.message }));
  const buyerRows = buyerApi.ok ? toNoteBuyerRows(buyerApi) : [];
  console.log(`[3b] 購入者の API ${buyerApi.ok ? `${buyerRows.length} 件` : `取得失敗（${buyerApi.error ?? 'API が ok を返さない'}）・buyerId は付けない`}`);

  // 3. 売上管理（月次総額）
  await page.goto('https://note.com/sitesettings/salesmanage', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(2000);
  // 2026-09-13 実 DOM: 売上管理ページに年/月 <select> は無い。当月は「今月の売上 … 総額 ¥N」、
  // 過去月は「処理済みの売上」表の行「YYYY年M月 <お支払日> ¥N <状況>」から読む。
  // 以前の `([\d,]+)\s*円` は説明文の「1,000円以上」を拾って必ず検算不一致になっていた。
  const dashboardTotalText = await evaluateStable(page, ({ year, month }) => {
    const text = document.body.innerText || '';
    const cur = text.match(/今月の売上[\s\S]*?(\d{4})年(\d{1,2})月1日[\s\S]*?総額\s*¥([\d,]+)/);
    if (cur && Number(cur[1]) === year && Number(cur[2]) === month) return cur[3];
    const row = new RegExp(`${year}年${month}月\\s+[^\\n]*?¥([\\d,]+)`).exec(text);
    return row ? row[1] : null;
  }, { year: Number(YEAR), month: Number(MONTH) });
  if (!dashboardTotalText) {
    // 前月は翌月 2 日の確定まで処理済みの表に行が無い。これは DOM の変化ではないので別の終了コードで止める
    if (isNoteSalesAggregating(await evaluateStable(page, () => document.body.innerText || ''))) {
      console.error(`PENDING: ${noteSalesPendingMessage(MONTH_ARG)}。1 バイトも書き込まない`);
      await ctx.close();
      process.exit(8);
    }
    console.error('ABORT: 売上管理ページから月次総額を読めなかった（selector 要校正）');
    await ctx.close();
    process.exit(7);
  }
  const dashboardTotal = Number(dashboardTotalText.replace(/,/g, ''));
  console.log(`[4] 売上管理 表示総額: ¥${dashboardTotal.toLocaleString()}`);
  const detailVerdict = emptyDetailVerdict(rawRows.length, dashboardTotal);
  if (detailVerdict === 'abort') {
    console.error(`ABORT: 明細行を 1 件も抽出できなかったのに表示総額は ¥${dashboardTotal.toLocaleString()}（DOM 構造が想定と違う可能性・selector 要校正）`);
    await ctx.close();
    process.exit(6);
  }
  if (detailVerdict === 'empty-month') console.log(`[4] ${MONTH_ARG} は販売 0 件（明細 0 行・表示総額 ¥0）。0 件の月として扱う`);

  // 4. 正規化・検算
  const magazines = loadMagazines();
  const bankIndex = bankArticleIndex();
  const publishedPath = join(ROOT, datasetPath('state.note-published'));
  const publishedItems = existsSync(publishedPath) ? JSON.parse(readFileSync(publishedPath, 'utf8')).items : [];
  const publishedIndex = publishedArticleIndex(publishedItems, readFileSync(join(ROOT, 'src/lib/note-magazines.ts'), 'utf8'));
  const log = existsSync(SALES_LOG) ? JSON.parse(readFileSync(SALES_LOG, 'utf8')) : { version: 1, currency: 'JPY', sales: [] };
  const entries = [];
  let unknownIdx = 0;
  for (const r of rawRows) {
    const dateIso = toIsoDate(r.date);
    const price = Number(r.priceText.replace(/[^\d]/g, ''));
    const cleanTitle = r.title.replace(/^(?:記事購入|マガジン|メンバーシップ)[・･]/, '');
    const resolved = resolveKnownSaleEntry(cleanTitle, log.sales) ?? resolveSaleEntry({ title: r.title, date: dateIso }, magazines, unknownIdx, bankIndex, publishedIndex);
    if (!resolved.resolved) unknownIdx++;
    // 販売履歴の表示は「記事購入・<題名>」「マガジン・<題名>」「メンバーシップ・<プラン>」。ログの title は題名だけ
    entries.push({ date: dateIso, productId: canonicalizeProductId(resolved.productId), title: cleanTitle, type: resolved.type, price });
  }

  const withBuyers = attachNoteBuyers(entries, buyerRows);
  entries.splice(0, entries.length, ...withBuyers.entries);
  console.log(`[4b] 購入者の ID: ${withBuyers.matched}/${entries.length} 件に付けた（付かない ${withBuyers.unmatchedEntries} 件・API の余り ${withBuyers.unusedRows} 件）`);

  const check = reconcileTotal(entries, dashboardTotal);
  console.log(`[5] 検算: 明細合計 ¥${check.computed.toLocaleString()} / 表示総額 ¥${check.expected.toLocaleString()}（差 ${check.diff}）`);
  if (!check.ok) {
    console.error(`ABORT: 検算が一致しない（差 ¥${check.diff}）。1 バイトも書き込まない`);
    console.error('  「もっとみる」の取りこぼし、または月フィルタのズレを確認すること');
    await ctx.close();
    process.exit(2);
  }
  console.log('[5] 検算 OK');

  // 公開中の記事の売上は unknown のまま書かない（資格に分類できず書き戻しが止まる・DN-1262）
  const stuck = publishedUnresolved(entries, publishedItems);
  if (stuck.length > 0) {
    console.error(`ABORT: 公開中の記事の売上 ${stuck.length} 件の productId を引けない。1 バイトも書き込まない`);
    for (const x of stuck) console.error(`  - ${x.date} 「${x.title}」 ${x.path ?? ''}（utmCampaign: ${x.utmCampaign ?? '無し'}）`);
    console.error('  scripts/lib/sales-normalize.mjs の SINGLE_ARTICLE_TITLE_RULES に題名と productId（sales-product-map の命名規則）を 1 行足して再実行する');
    await ctx.close();
    process.exit(9);
  }

  const unresolvedCount = entries.filter((e) => e.productId.startsWith('article:unknown-')).length;
  if (unresolvedCount > 0) {
    console.log(`[6] 未解決 productId ${unresolvedCount} 件（article:unknown-* で保留・後で /record-sales か手動修正で確定させる）`);
  }

  // 確定した月（翌月 2 日以降）は売上管理の月別詳細から手数料控除後売上も読む（月の受取額の note 分・net-receipts.mjs）。
  // 読めなくても販売履歴の記録は止めない。同じ総額で前に読めた値があれば引き継ぐ
  const fetchedDay = jst(now);
  const finalized = isNoteMonthFinalized(MONTH_ARG, fetchedDay);
  const prevRec = log.months?.[MONTH_ARG];
  let receipts = prevRec?.net != null && prevRec.total === dashboardTotal ? { net: prevRec.net, fee: prevRec.fee } : null;
  if (finalized) {
    const [yy, mm] = MONTH_ARG.split('-').map(Number);
    await page.goto(`https://note.com/dashboard/salesmanage?datespan=${MONTH_ARG.replace('-', '')}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4000);
    const detailText = await page.evaluate(() => document.body.innerText || '');
    const detail = detailText.includes(`${yy}年${mm}月の売上詳細`) ? parseNoteSalesDetail(detailText) : null;
    if (detail?.net != null && detail.gross === dashboardTotal) {
      receipts = { net: detail.net, fee: Math.abs(detail.fee ?? 0) };
      console.log(`[6] 手数料控除後売上 ¥${detail.net.toLocaleString()}（売上 ¥${detail.gross.toLocaleString()}・手数料 ¥${receipts.fee.toLocaleString()}）`);
    } else {
      console.log(`[6] WARN: 月別詳細の手数料控除後売上を読めない（${detail ? `売上 ${detail.gross} / 総額 ${dashboardTotal}` : '月別詳細の見出しが無い'}）。${receipts ? '前回の値を引き継ぐ' : '受取額の note 分は推計になる'}`);
    }
  }

  if (!COMMIT) {
    console.log(`\n[dry-run] ${entries.length} 件を書き込み対象として検出（未反映・実書き込みは --commit）`);
    await ctx.close();
    process.exit(0);
  }

  // 5. 差し替え（追記ではない）
  const kept = (log.sales || []).filter((s) => !String(s.date || '').startsWith(MONTH_ARG));
  const removed = (log.sales || []).length - kept.length;
  log.sales = [...kept, ...entries.map(({ date, productId, title, type, price, buyerId, receipt }) => ({ date, productId, title, type, price, ...(buyerId ? { buyerId } : {}), ...(receipt ? { receipt } : {}) }))];
  log.updatedAt = todayJst(now);
  // 月ごとの取得記録。finalized=true は note の確定日（翌月 2 日）以降に月次表示と検算一致したもの。
  // 事業レビュー・実験計測はこれが true の月だけを確定値として扱う（確定前の値を完了と呼ばない）
  log.months = { ...(log.months ?? {}), [MONTH_ARG]: { fetchedAt: now.toISOString(), count: entries.length, total: dashboardTotal, finalized, ...(receipts ?? {}) } };
  writeDataset(ROOT, 'note.sales', log); // 型（NoteSalesLog）を検査してから書く。合わなければ 1 バイトも書かない
  console.log(`[6] ${datasetPath('note.sales')} を更新: ${MONTH_ARG} を ${removed} 件 → ${entries.length} 件へ差し替え`);

  await ctx.close();
  process.exit(0);
} catch (e) {
  console.error(`ABORT: 想定外のエラー — ${e.message}`);
  await ctx.close();
  process.exit(1);
}

/** "2026年7月17日" → "2026-07-17" */
function toIsoDate(jaDate) {
  const m = /^(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(jaDate || '');
  if (!m) return jaDate;
  return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
}
