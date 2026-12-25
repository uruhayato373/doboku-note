#!/usr/bin/env node
/**
 * kdp-publish.mjs
 * ---------------------------------------------------------------------------
 * Amazon KDP へ Kindle 本を「新規エントリ作成 → 詳細記入 → カテゴリー → 原稿/表紙アップロード
 * → AI申告 → アクセシビリティ → 価格 → 出版」まで駆動する Playwright パブリッシャ。
 * note-publish.mjs と同じ「システム Chrome(channel:chrome) + 永続プロファイル(ログイン保存)
 * + proxy + ignoreHTTPSErrors」方式。真実源(メタデータ/申告/カテゴリー経路) = lib/kdp-common.mjs
 * (=config/kdp-memo.json の defaults + books[id])。
 *
 * ★限界（正直に明記）★
 *   - KDP/Amazon は bot 検知が強く、ログイン・出版時に CAPTCHA / 2FA を出す。これらは人が処理する。
 *   - 収益アカウントのため、既定は下書き保存まで。実出版は --commit-publish 必須。
 *
 * 使い方:
 *   node scripts/kindle/kdp-publish.mjs --id <id>                    # 新規提出(下書き保存まで・出版せず)＋チェックリスト
 *   node scripts/kindle/kdp-publish.mjs --id <id> --commit-publish   # 上記＋出版(不可逆)＋出版後検証
 *   node scripts/kindle/kdp-publish.mjs --sync-status                # catalog 各冊を本棚でタイトル検索し {asin,status,提出日} を突合
 *   node scripts/kindle/kdp-publish.mjs --select-status [--ids <id,...>]  # KDP セレクトの登録・期間・自動更新を冊ごとに読む(読み取りのみ)
 *   node scripts/kindle/kdp-publish.mjs --select-renewal-off --ids <id,...> [--commit]  # 販売停止の本だけ、セレクトの自動更新をオフにする(既定は dry-run・運営者の承認後)
 *   node scripts/kindle/kdp-publish.mjs --id <id> --update-manuscript [--commit [--commit-publish]]
 *                                                             # LIVE本の原稿だけを差し替え(--commit-publish で再出版)
 *   node scripts/kindle/kdp-publish.mjs --id <id> --publish-only --commit-publish
 *                                                             # 下書き保存済みの本を出版。content で「回答が正しいことを確認」を付け直してから価格ページへ
 *   node scripts/kindle/kdp-publish.mjs --id <id> --update-cover [--cover <jpg>] [--commit [--commit-publish]]
 *                                                             # LIVE本の表紙だけを差し替え(既定 scripts/kindle-dist/<id>.jpg・--commit-publish で再出版)
 *   node scripts/kindle/kdp-publish.mjs --id <id> --update-description [--commit [--commit-publish]]
 *                                                             # LIVE本の内容紹介だけを kdp-memo の liveDescription(無ければ description)へ差し替え(既定は現在の文との差の表示のみ)
 *   node scripts/kindle/kdp-publish.mjs --list-drafts               # 本棚を .tmp へダンプ(読み取り)。下書き表示を削除候補と保護(catalog の出版停止・ASIN あり)に分けて出す
 *   node scripts/kindle/kdp-publish.mjs --delete-drafts <ASIN,...>   # 下書きのみ削除(1件ずつ・下書きassert)。catalog の出版停止・ASIN ありの本は除外して出力(catalog を読めなければ止める)
 *   node scripts/kindle/kdp-publish.mjs --dump --asin <ASIN> --page <details|content|pricing>  # UI変更時の較正
 *   node scripts/kindle/kdp-publish.mjs --diag-category --asin <ASIN>  # カテゴリーカスケードの候補実測(A/E系較正)
 *
 * 罠: 原稿・表紙を上げると出る「回答が正しいことを確認」のチェックは下書き保存で残らない。出版はどのモードも
 *   republishFromContent（content でチェック→保存して続行→価格を検証→出版）を通す（価格ページ直行は「この項目は必須です」×2・DN-1310）。
 * 再開性(重複防止): 新規提出で発番したドラフト ASIN を商品の正本（config/products.json）の書籍の行の draftAsin に永続化し、
 *   次回 --id 実行時に draftAsin があれば新規作成せず既存ドラフトへ直行する([[kindle-dup-prevention]])。
 * ---------------------------------------------------------------------------
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync, existsSync, mkdirSync, writeSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { epubTitle, epubTitleIssue, fileSha256, recordUploaded } from '../lib/kindle-uploaded.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { fetchFailDominant } from '../lib/inconclusive-gate.mjs';
import { selectShelfRow } from '../lib/kdp-shelf-match.mjs';
import { resolveBook, validateBook, getDefaults, hasSpec, partitionDraftDeletion, publishPreflightIssue, descriptionToHtml, descriptionLines } from '../lib/kdp-common.mjs';
import { resolveProfileDir } from '../lib/playwright-auth-profile.mjs';
import { leanContextOptions } from '../lib/playwright-launch.mjs';
import { jstClock, todayJst } from '../lib/jst-date.mjs';
import { updateKindleCatalog } from '../lib/product-registry.mjs';
import { loadKindleCatalog } from '../lib/kindle-catalog.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { sleep } from '../lib/sleep.mjs';

const PROFILE = resolveProfileDir('kdp', { cwd: ROOT, repoRoot: ROOT });
const PROXY = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '';
const TMP = join(ROOT, '.tmp');
mkdirSync(TMP, { recursive: true });
// 書籍の行（正本 config/products.json の Kindle 商品）。読めなければ null（呼び手が止める）
const readCatalog = () => { try { return { books: loadKindleCatalog() }; } catch { return null; } };
const readCatalogRow = (id) => readCatalog()?.books.find((b) => b.id === id) || null;

// ── 引数 ─────────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const getArg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const ID = getArg('--id');
const COMMIT_PUBLISH = argv.includes('--commit-publish');
const MODE_SYNC = argv.includes('--sync-status');
const MODE_SELECT = argv.includes('--select-status');
const MODE_SELECT_OFF = argv.includes('--select-renewal-off');
const MODE_LIST = argv.includes('--list-drafts');
const MODE_DELETE = argv.includes('--delete-drafts');
const MODE_DUMP = argv.includes('--dump');
const MODE_DIAG_CAT = argv.includes('--diag-category');
const MODE_PUBLISH_ONLY = argv.includes('--publish-only');
const MODE_SET_PRICE = argv.includes('--set-price');
const MODE_UPDATE_MANUSCRIPT = argv.includes('--update-manuscript');
const MODE_UPDATE_COVER = argv.includes('--update-cover');
const MODE_UPDATE_DESC = argv.includes('--update-description');
const COMMIT = argv.includes('--commit');
const BOOKLESS = MODE_SYNC || MODE_SELECT || MODE_SELECT_OFF || MODE_LIST || MODE_DELETE;
if (!ID && !BOOKLESS) { console.error('--id <book id> required（または --sync-status / --select-status / --select-renewal-off / --list-drafts / --delete-drafts）'); process.exit(1); }

const defaults = getDefaults();

// ── データ準備（book-less モードでは不要）─────────────────────────────────
let book = null;
if (ID && (MODE_SET_PRICE || MODE_UPDATE_COVER) && !hasSpec(ID)) {
  // spec の無い既刊（A 系＝build-takuitsu-reconstruct 製）は catalog を価格・タイトルの真実源にする。
  const row = readCatalogRow(ID);
  if (!row) { console.error(`ABORT: spec も catalog 行も無い: ${ID}`); process.exit(1); }
  book = { id: ID, title: row.title, price: row.priceJpy, aiDeclaration: defaults.aiDeclaration };
  console.log(`[prep] ${ID} は spec 無し → catalog の title / priceJpy ¥${book.price} を使う`);
} else if (ID) {
  book = resolveBook(ID, { requireMemo: !(MODE_DUMP || MODE_DIAG_CAT || MODE_SET_PRICE || MODE_UPDATE_COVER) });
  const errs = validateBook(book);
  if (errs.length && !(MODE_DUMP || MODE_DIAG_CAT)) { console.error('ABORT: メタデータ検証エラー:\n  - ' + errs.join('\n  - ')); process.exit(1); }
  book.epub = join(homedir(), 'Downloads', `kindle-${ID}.epub`);
  book.cover = join(homedir(), 'Downloads', `kindle-cover-${ID}.jpg`);
  if (!MODE_DUMP && !MODE_DIAG_CAT && !MODE_PUBLISH_ONLY && !MODE_SET_PRICE && !MODE_UPDATE_COVER && !MODE_UPDATE_DESC) {
    const requiredFiles = MODE_UPDATE_MANUSCRIPT ? [['EPUB', book.epub]] : [['EPUB', book.epub], ['表紙', book.cover]];
    for (const [label, f] of requiredFiles) {
      if (!existsSync(f)) { console.error(`ABORT: ${label} が無い: ${f}\n（先に npm run sync-kindle-dist -- --downloads ${ID} で配置）`); process.exit(1); }
    }
    const issue = epubTitleIssue(epubTitle(book.epub), book);
    if (issue) { console.error(`ABORT: ${issue}\n（この id の原稿から作り直す。別の本の中身を上げない）`); process.exit(1); }
  }
  if (!book.catVerified) console.log(`[prep] ⚠ カテゴリー末端「${book.catLeaf}」は未検証。提出前に --diag-category で確認推奨`);
  console.log(`[prep] id=${ID} title="${(book.title || '').slice(0, 34)}" price=¥${book.price} mode=${COMMIT_PUBLISH ? 'PUBLISH(出版する)' : 'DRAFT(下書きのみ)'}`);
}
if (MODE_UPDATE_COVER) {
  // 表紙の真実源は private R2 の kindle/dist/<id>.jpg（手元は scripts/kindle-dist/・asset-hydrate -- --group kindle-dist で取り戻す）（A 系はファイル名が小文字）。
  const candidates = getArg('--cover') ? [getArg('--cover')] : [ID, ID.toLowerCase()].map((n) => join(ROOT, 'scripts/kindle-dist', `${n}.jpg`));
  book.cover = candidates.find((f) => existsSync(f));
  if (!book.cover) { console.error(`ABORT: 表紙が無い: ${candidates.join(' / ')}\n（R2 に退避済み。npm run asset-hydrate -- --group kindle-dist で取り戻す）`); process.exit(1); }
  if (!/\.jpe?g$/i.test(book.cover)) { console.error(`ABORT: 表紙は JPEG のみ: ${book.cover}`); process.exit(1); }
}

// ── catalog draftAsin ヘルパ（再開性=重複防止）──────────────────────────
const getDraftAsin = (id) => { const c = readCatalog(); return c?.books?.find((b) => b.id === id)?.draftAsin || null; };
// 書き換えは updateKindleCatalog（正本へ戻す）だけ
const setDraftAsin = (id, asin) => {
  const wrote = updateKindleCatalog((c) => {
    const b = c.books.find((x) => x.id === id); if (!b || b.draftAsin === asin) return false;
    b.draftAsin = asin;
    return true;
  });
  if (wrote) console.log(`[catalog] draftAsin 記録: ${id} = ${asin}`);
};

const K = (id) => `kdp-${id || 'bookshelf'}`;
const shot = async (page, step) => { try { await page.screenshot({ path: join(TMP, `${K(ID)}-${step}.png`) }); console.log(`[shot] .tmp/${K(ID)}-${step}.png`); } catch {} };

// ── AI 生成コンテンツ申告（コンテンツページ・新規提出／価格改定／原稿差し替えで共用）──
// 2026-09-23: KDP が申告を必須化（require_generative_ai_questionnaire_affirmation=true）。7 月提出の
// 既刊は未回答のまま残り、価格改定の出版が「この項目は必須です」で弾かれた（d-00/d-03 実測）。
// 回答済みの本は申告を書き換えない（提出時の申告を尊重）。未回答のときだけ config の値で埋める。
const AI_SELECTS = { text: '#generative-ai-questionnaire-text', images: '#generative-ai-questionnaire-images', translations: '#generative-ai-questionnaire-translations' };
const readAiDeclaration = (page) => page.evaluate((sels) => {
  const out = {};
  for (const [k, s] of Object.entries(sels)) out[k] = document.querySelector(s)?.value ?? null;
  out.present = !!document.querySelector(sels.text);
  out.answered = [...document.querySelectorAll('[data-a-accordion-name="generative-ai-questionnaire-accordion"] [role="radio"]')]
    .some((r) => r.getAttribute('aria-checked') === 'true');
  return out;
}, AI_SELECTS);
const aiAnswered = (st, ai) => {
  const anyAi = ai.text !== 'NONE' || ai.images !== 'NONE' || ai.translations !== 'NONE';
  return st.answered && (!anyAi || (st.text && st.images && st.translations));
};
async function fillAiDeclaration(page, ai) {
  const anyAi = ai.text !== 'NONE' || ai.images !== 'NONE' || ai.translations !== 'NONE';
  const target = anyAi ? 'はい' : 'いいえ';
  const row = page.locator(`[data-a-accordion-name="generative-ai-questionnaire-accordion"] [data-a-accordion-row-name="${anyAi ? 'yes' : 'no'}"] a.a-accordion-row`);
  const radio = (await row.count()) ? row.first() : page.getByText(target, { exact: true }).first();
  await radio.scrollIntoViewIfNeeded(); await sleep(400);
  await radio.click(); await sleep(2000);
  // 既に「いいえ」の本を「はい」へ変えると、1 回のクリックでは選択欄が開かないことがある
  // （2026-09-28 d-03 の表紙差し替えで selectOption が不可視のまま timeout）。開くまで押し直す。
  for (let i = 0; anyAi && i < 3 && !(await page.locator(AI_SELECTS.text).isVisible().catch(() => false)); i++) {
    await radio.click().catch(() => {}); await sleep(2500);
  }
  if (anyAi) {
    // option の value は内部値（NONE / FEW_AND_EXTENSIVE …）と同一
    for (const [k, sel] of Object.entries(AI_SELECTS)) await page.selectOption(sel, { value: ai[k] || 'NONE' });
    // 画像=AI生成 を選ぶと「使用したAIツール名」が必須で出現
    if (ai.images !== 'NONE' && ai.imageTool) {
      await sleep(1500);
      const near = page.locator(AI_SELECTS.images).locator('xpath=ancestor::div[contains(@class,"a-row")][1]/following::input[@type="text"][1]');
      try { await near.fill(ai.imageTool); console.log(`[ai] AIツール名="${ai.imageTool}"`); } catch { console.log('[ai] AIツール名 記入失敗'); }
    }
  }
  console.log(`[ai] AI申告: ${target}${anyAi ? ` (text=${ai.text} img=${ai.images} tr=${ai.translations})` : ''}`);
}

// 原稿・表紙をアップロードすると、AI 申告とアクセシビリティの下に「回答が正しいことを確認」の
// チェック欄が出る（React 動的描画）。未チェックだと出版で「この項目は必須です」×2 になる
// （2026-09-28 A-01 表紙差し替えで実測）。一致するものをすべてチェックし、{ found, clicked } を返す。
async function affirmUploadAnswers(page) {
  return page.evaluate(() => {
    let found = 0, clicked = 0;
    for (const b of document.querySelectorAll('input[type="checkbox"], [role="checkbox"]')) {
      const ctx = (b.closest('label,div,section,li') || {}).textContent || '';
      if (!/回答が正しいこと|確認することになります|新しい原稿または表紙/.test(ctx) || b.disabled) continue;
      const checked = b.type === 'checkbox' ? b.checked : b.getAttribute('aria-checked') === 'true';
      found++;
      if (!checked) { b.click(); clicked++; }
    }
    return { found, clicked };
  });
}

// 既刊のコンテンツページで AI 申告が未回答なら埋めて下書き保存する。
// 戻り値: 'already'（回答済み）/ 'needed'（dry-run で未回答を検出）/ 'filled'（埋めて保存・再検証済み）
async function ensureAiDeclarationSaved(page, titleId, ai, { commit }) {
  const url = `https://kdp.amazon.co.jp/ja_JP/title-setup/kindle/${titleId}/content`;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector(AI_SELECTS.text, { state: 'attached', timeout: 30000 }).catch(() => {});
  await sleep(3000);
  const st = await readAiDeclaration(page);
  if (!st.present) throw new Error('コンテンツページに AI 申告欄が見つからない（UI 変更の可能性）');
  if (aiAnswered(st, ai)) return 'already';
  if (!commit) return 'needed';
  await fillAiDeclaration(page, ai);
  await page.locator('#save-announce').click({ timeout: 10000 });
  let saved = false;
  for (let t = 0; t < 12 && !saved; t++) { await sleep(2500); saved = /正常に保存しました/.test(await page.evaluate(() => document.body.innerText || '').catch(() => '')); }
  if (!saved) throw new Error('AI 申告の下書き保存で「正常に保存しました」を確認できない');
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForSelector(AI_SELECTS.text, { state: 'attached', timeout: 30000 }).catch(() => {});
  await sleep(3000);
  const after = await readAiDeclaration(page);
  if (!aiAnswered(after, ai)) throw new Error(`AI 申告が保存後に未回答のまま: ${JSON.stringify(after)}`);
  return 'filled';
}

// 出版ボタン押下後の結果。成功＝価格ページを離れ（本棚 ?publishedId= へ遷移）、可視のエラーが無いこと。
// 2026-09-23: 旧判定は本文に「保存」等の語があれば成功としており、ボタン名「下書きとして保存」に
// 一致して必須項目エラーを成功と誤報した（d-00/d-03）。本文の文言では判定しない。
async function readPublishOutcome(page) {
  let errors = [];
  for (let t = 0; t < 12; t++) {
    await sleep(2500);
    errors = await page.evaluate(() => [...document.querySelectorAll('.a-alert-error')]
      .filter((e) => e.offsetWidth || e.offsetHeight)
      .map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean)).catch(() => []);
    if (errors.length || !/\/pricing/i.test(page.url())) break;
  }
  // 失敗時はエラー表示の付いた欄を特定する（「この項目は必須です」だけでは直す場所が分からない）
  const fields = errors.length ? await page.evaluate(() => {
    const vis = (e) => !!(e.offsetWidth || e.offsetHeight);
    return [...document.querySelectorAll('.a-alert-inline-error, .a-form-error, [aria-invalid="true"]')].filter(vis).map((e) => {
      const input = e.matches('input,select,textarea') ? e : e.closest('.a-row, .a-section, td, div')?.querySelector('input,select,textarea');
      const box = e.closest('tr, .a-section, .a-box, .a-row');
      return { name: input?.name || input?.id || null, near: (box?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120) };
    });
  }).catch(() => []) : [];
  return { ok: !errors.length && !/\/pricing/i.test(page.url()), errors, fields, url: page.url() };
}

// 既刊の編集ページ（title-setup）は Amazon の再認証（/ap/signin・max_auth_age=0）を挟むことがある
// （2026-09-28 A-01 実測: 本棚はログイン済みでも content へ直行すると再認証へ飛ぶ）。パスワードは人が入れる。
async function gotoTitleSetup(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (!/\/ap\/signin/.test(page.url())) return true;
  console.log('[auth] KDP が再認証を要求 → 開いたブラウザでパスワードを入力してください（最大 3 分待機）…');
  for (let i = 0; i < 72; i++) {
    await sleep(2500);
    if (/kdp\.amazon\.co\.jp\/.*title-setup\/kindle\//.test(page.url())) { await page.waitForLoadState('domcontentloaded').catch(() => {}); return true; }
  }
  return false;
}

// content ページを経由して価格ページで出版する（不可逆・DN-1310）。表紙差し替え・原稿差し替え・--publish-only で共用。
// 「回答が正しいことを確認」のチェックは下書き保存では残らず、再読込で未チェックに戻る（2026-09-28 c-07・2026-11-27 c-I 実測・
// 出版で「この項目は必須です」×2）。content でチェックし直して「保存して続行」で pricing へ進む（URL 直行では確認が付かない）。
// 原稿・表紙を保存すると KDP が処理し直し、終わるまで pricing は content へ戻される（2026-09-28 A-01 実測）。最大 10 分待つ。
// 戻り値: { ok: true, url } / { ok: false, code, reason }（code は呼び手の exit code: 3＝出版前に止めた・4＝押したが出版を確かめられない）
async function republishFromContent(page, contentUrl, { expectPrice, expectRoyalty = null, tag }) {
  for (let t = 0; t < 20; t++) {
    if (t > 0) { console.log(`[${tag}] 原稿の再処理待ち（価格ページがまだ開けない）… ${t * 30}s`); await sleep(24000); }
    if (!(await gotoTitleSetup(page, contentUrl))) continue;
    await page.waitForSelector('#save-and-continue-announce', { state: 'attached', timeout: 30000 }).catch(() => {});
    await sleep(3000);
    const aff = await affirmUploadAnswers(page);
    if (t === 0) console.log(`[${tag}] 出版前の回答の確認チェック: ${aff.found} 欄（今回チェック ${aff.clicked}）`);
    await sleep(1000);
    await page.locator('#save-and-continue-announce').click({ timeout: 10000 }).catch(() => {});
    for (let w = 0; w < 6 && !/\/pricing/i.test(page.url()); w++) await sleep(2500);
    if (/\/pricing/i.test(page.url())) { await sleep(4000); break; }
  }
  const read = await page.evaluate(() => ({
    price: document.querySelector('input[name="data[digital][channels][amazon][JP][price_vat_inclusive]"]')?.value || '',
    royalty: document.querySelector('input[name="data[digital][royalty_rate]-radio"]:checked')?.value || '',
  })).catch(() => ({ price: '', royalty: '' }));
  const issue = publishPreflightIssue({ url: page.url(), ...read }, { expectPrice, expectRoyalty });
  console.log(`[${tag}] 出版前の検証: JP 価格=${read.price || '?'} / ロイヤリティ=${read.royalty || '?'} / 期待=¥${expectPrice}${expectRoyalty ? `・${expectRoyalty}` : ''}`);
  if (issue) { await shot(page, `${tag}-pub-preflight-fail`); return { ok: false, code: 3, reason: `${issue} → 出版せず停止` }; }
  console.log(`[${tag}] ★出版: 「Kindle本を出版」クリック…`);
  let clicked = false;
  for (const sel of ['#save-and-publish', '#save-and-publish-announce', 'button:has-text("Kindle 本を出版")', 'button:has-text("Kindle本を出版")']) {
    try { const l = page.locator(sel); if (await l.count()) { await l.first().scrollIntoViewIfNeeded(); await l.first().click({ timeout: 10000 }); clicked = true; break; } } catch {}
  }
  if (!clicked) { await shot(page, `${tag}-pub-btn-fail`); return { ok: false, code: 3, reason: '出版ボタンが見つからない' }; }
  const outcome = await readPublishOutcome(page);
  await shot(page, `${tag}-published`);
  if (!outcome.ok) {
    for (const f of outcome.fields) console.error(`  欄: ${f.name || '(名前なし)'} … ${f.near}`);
    return { ok: false, code: 4, reason: `出版されていない（URL=${outcome.url}）${outcome.errors.length ? ' エラー: ' + outcome.errors.join(' / ') : ''}` };
  }
  return { ok: true, url: outcome.url };
}

// 保存に成功した原稿・表紙のハッシュを catalog の uploaded に書く（管理画面の台帳が手元の版とのずれを出す・lib/kindle-uploaded.mjs）。
const writeCatalogUploaded = (id, files, via) => {
  const wrote = updateKindleCatalog((c) => {
    const b = c.books.find((x) => x.id === id); if (!b) return false;
    const at = jstClock().toISOString().slice(0, 19) + '+09:00'; // JST の壁時計（YYYY-MM-DDTHH:mm:ss+09:00）
    for (const [part, path] of Object.entries(files)) recordUploaded(b, part, fileSha256(path), { at, via });
    return true;
  });
  if (wrote) console.log(`[catalog] ${id} uploaded 記録（${Object.keys(files).join('・')}・${via}）`);
};

// 改定成功時に catalog.priceJpy を書き戻す（spec と catalog の片側残りを作らない・check-kindle-prices）。
const writeCatalogPrice = (id, price, from) => {
  const wrote = updateKindleCatalog((c) => {
    const b = c.books.find((x) => x.id === id); if (!b) return false;
    b.priceJpy = price;
    (b.priceHistory ||= []).push({ date: todayJst(), from: Number(from), to: price });
    return true;
  });
  if (wrote) console.log(`[catalog] ${id} priceJpy = ${price}（商品の正本）`);
};
const ROYALTY_RADIO = { 0.7: '70_PERCENT', 0.35: '35_PERCENT' };

// ── 起動 ─────────────────────────────────────────────────────────────────
const ctx = await chromium.launchPersistentContext(PROFILE, leanContextOptions({
  headless: false, channel: 'chrome', proxy: PROXY ? { server: PROXY } : undefined,
  ignoreHTTPSErrors: true, viewport: { width: 1366, height: 1000 },
  args: ['--disable-blink-features=AutomationControlled'],
}));

try {
  const page = ctx.pages()[0] || (await ctx.newPage());

  // 1. ログインゲート（未ログインなら headful で人がログイン→永続プロファイルに保存）
  await page.goto('https://kdp.amazon.co.jp/ja_JP/bookshelf', { waitUntil: 'domcontentloaded', timeout: 60000 });
  let loggedIn = false;
  for (let i = 0; i < 48; i++) {
    await sleep(2500);
    let t = ''; try { t = await page.evaluate(() => document.body.innerText || ''); } catch {}
    if (/\/bookshelf/.test(page.url()) && /(本棚|Bookshelf|新しい本を作成|タイトルの新規作成)/.test(t)) { loggedIn = true; break; }
    if (i === 0 && /signin|ap\/signin|login/.test(page.url())) console.log('[1] 未ログイン → ブラウザで手動ログイン（CAPTCHA/2FA も人が処理）。ログイン後プロファイルに保存されます…');
  }
  if (!loggedIn) { console.error('ABORT: KDP 本棚に到達できず（ログイン未完 or チャレンジ）'); await shot(page, '01-login'); await ctx.close(); process.exit(2); }
  console.log('[1] login gate OK');

  // アカウント照合（defaults.accountEmail が設定されていれば必須照合。null なら検出値をログ）
  {
    let detected = '';
    try { detected = await page.evaluate(() => (document.body.innerText.match(/[\w.+-]+@[\w.-]+\.\w+/) || [''])[0]); } catch {}
    if (book?.accountEmail || defaults.accountEmail) {
      const want = book?.accountEmail || defaults.accountEmail;
      let bodyt = ''; try { bodyt = await page.evaluate(() => document.body.innerText || ''); } catch {}
      if (!bodyt.includes(want)) { console.error(`ABORT: account "${want}" が本棚に見当たらない（誤アカウント防止）`); await shot(page, '01b-account'); await ctx.close(); process.exit(2); }
      console.log(`[1b] account assert OK (${want})`);
    } else {
      console.log(`[1b] account assert スキップ（検出=${detected || '不明'}）。有効化するには ${datasetPath('config.kdp-memo')} defaults.accountEmail を設定`);
    }
  }

  // ═══ MODE: --update-manuscript / --update-cover / --update-description（LIVE本の原稿・表紙・内容紹介の 1 つだけを安全に差し替え）════
  // 選んだ 1 つのほか（詳細のほかの欄・価格・KDP Select）には触れない。タイトル・ASIN・販売状態を本棚と
  // コンテンツページの両方で照合し、既存 LIVE 本以外は fail-closed で停止する（3 モード共通）。
  if (MODE_UPDATE_MANUSCRIPT || MODE_UPDATE_COVER || MODE_UPDATE_DESC) {
    const catalog = readCatalog();
    const catalogBook = catalog?.books?.find((b) => b.id === ID);
    if (!catalogBook?.asin || catalogBook.status !== 'live') {
      console.error(`ABORT: catalog の ${ID} が ASIN 付き live ではない`);
      await ctx.close(); process.exit(2);
    }
    if (catalogBook.title !== book.title) {
      console.error(`ABORT: spec と catalog のタイトル不一致\n  spec=${book.title}\n  catalog=${catalogBook.title}`);
      await ctx.close(); process.exit(2);
    }

    const input = page.locator('#podbookshelftable-search-input');
    if (!(await input.count())) {
      console.error('ABORT: 本棚の検索窓が見つからない'); await ctx.close(); process.exit(2);
    }
    await input.first().fill(book.title);
    await page.keyboard.press('Enter');
    await sleep(3200);
    const shelf = await page.evaluate(({ title, asin }) => {
      const rows = [...document.querySelectorAll('tr.mt-row')];
      for (const tr of rows) {
        const text = (tr.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text.includes('著:') || !text.includes(`ASIN: ${asin}`)) continue;
        const hrefs = [...tr.querySelectorAll('a[href]')].map((a) => a.getAttribute('href') || '');
        const setup = hrefs.find((h) => /title-setup\/kindle\/[A-Z0-9]+\//i.test(h)) || '';
        return {
          text,
          shelfTitle: text.split('著:')[0].trim(),
          status: (text.match(/下書き|レビュー中|販売中|ブロック|出版準備中|非公開/) || [])[0] || null,
          titleId: (setup.match(/title-setup\/kindle\/([A-Z0-9]+)\//i) || [])[1] || null,
          titleHeadMatches: text.split('著:')[0].trim().startsWith(title.slice(0, 12)),
        };
      }
      return null;
    }, { title: book.title, asin: catalogBook.asin });
    if (!shelf || shelf.status !== '販売中' || !shelf.titleHeadMatches) {
      console.error(`ABORT: 本棚の LIVE 行を一意に照合できない（${JSON.stringify(shelf)}）`);
      await shot(page, 'update-shelf-fail'); await ctx.close(); process.exit(2);
    }

    // 行内リンクが遅延描画される UI では、直前の較正ダンプから内部 titleId を補助取得する。
    // 遷移後に title/ASIN を再照合するため、この値だけを信頼して更新することはない。
    let titleId = shelf.titleId;
    if (!titleId) {
      const dump = join(TMP, `kdp-${ID}-dump-content.html`);
      const html = existsSync(dump) ? readFileSync(dump, 'utf8') : '';
      titleId = (html.match(/title-setup\/kindle\/([A-Z0-9]+)\/content/) || [])[1] || null;
    }
    if (!titleId) {
      console.error('ABORT: 既存 LIVE 本の内部 titleId を取得できない'); await ctx.close(); process.exit(2);
    }

    const contentUrl = `https://kdp.amazon.co.jp/ja_JP/title-setup/kindle/${titleId}/content`;
    if (!(await gotoTitleSetup(page, contentUrl))) {
      console.error('ABORT: 再認証が完了しなかった'); await shot(page, 'update-reauth-fail'); await ctx.close(); process.exit(2);
    }
    await page.waitForSelector('#data-assets-interior-file-upload-AjaxInput', { state: 'attached', timeout: 30000 });
    const current = await page.evaluate(() => ({
      title: (document.querySelector('#data-title-text')?.textContent || '').trim(),
      hiddenTitle: document.querySelector('input[name="data[title]"]')?.value || '',
      filename: document.querySelector('#data-assets-interior-asset-filename')?.value || '',
      status: document.querySelector('#data-assets-interior-asset-status-msg')?.value || '',
    }));
    if (current.title !== book.title || current.hiddenTitle !== book.title) {
      console.error(`ABORT: コンテンツページのタイトル不一致\n  visible=${current.title}\n  hidden=${current.hiddenTitle}`);
      await shot(page, 'update-title-fail'); await ctx.close(); process.exit(2);
    }
    const body = await page.evaluate(() => document.body.innerText || '');
    if (body.includes('ASIN:') && !body.includes(catalogBook.asin)) {
      console.error(`ABORT: コンテンツページの ASIN が catalog と不一致（期待 ${catalogBook.asin}）`);
      await ctx.close(); process.exit(2);
    }

    if (MODE_UPDATE_DESC) {
      const next = book.liveDescription || book.description;
      const detailsUrl = contentUrl.replace(/\/content$/, '/details');
      // 内容紹介と、触らないほかの欄（保存で変わっていないことを確かめる）を読む
      const readDetails = async () => {
        if (!(await gotoTitleSetup(page, detailsUrl))) return null;
        await page.waitForSelector('#data-title', { state: 'attached', timeout: 30000 });
        await page.waitForFunction(() => Object.values(window.CKEDITOR?.instances || {})[0]?.status === 'ready', null, { timeout: 30000 }).catch(() => {});
        return page.evaluate(() => {
          const editors = Object.values(window.CKEDITOR?.instances || {});
          const others = {};
          for (const el of document.querySelectorAll('input[id^="data-"]:not([type=hidden]), select[id^="data-"]')) {
            others[el.id] = ['checkbox', 'radio'].includes(el.type) ? el.checked : el.value;
          }
          return { html: editors.length === 1 && editors[0].status === 'ready' ? editors[0].getData() : null, title: document.querySelector('#data-title')?.value || '', others };
        });
      };
      const stop = async (msg, code) => { console.error(`ABORT: ${msg}`); await shot(page, 'desc-fail'); await ctx.close(); process.exit(code); };
      const before = await readDetails();
      if (!before) await stop('詳細ページの再認証が完了しなかった', 2);
      // 販売中の本は書名の欄が編集できず、入力欄でないことがある。書名はコンテンツページで照合済み
      if (before.title && before.title !== book.title) await stop(`詳細ページのタイトル不一致（${before.title}）`, 2);
      if (!before.html) await stop('いまの内容紹介を読めない（編集欄が 1 つに決まらないか空）', 3);
      const now = descriptionLines(before.html);
      const want = descriptionLines(descriptionToHtml(next));
      console.log(`[desc] 本棚照合 OK: ${ID} / ${catalogBook.asin} / titleId=${titleId} / 文の元=${book.liveDescription ? 'liveDescription' : 'description'}`);
      for (const l of now.filter((x) => !want.includes(x))) console.log(`  - ${l}`);
      for (const l of want.filter((x) => !now.includes(x))) console.log(`  + ${l}`);
      const same = now.join('\n') === want.join('\n');
      if (same) console.log('[desc] 内容紹介は既に同じ文（編集欄。販売ページへの反映は別）');
      if (same || !COMMIT) {
        if (!same) console.log(`[desc] dry-run 完了（いま ${now.length} 行 → ${want.length} 行。--commit で下書き保存、--commit-publish を足すと再出版まで）`);
        await shot(page, 'desc-dry-run');
        // 下書き保存だけ済んだ本は、同じコマンドで再出版へ進める
        if (!(same && COMMIT && COMMIT_PUBLISH)) { await ctx.close(); process.exit(0); }
      } else {
        await page.evaluate((h) => { const e = Object.values(window.CKEDITOR.instances)[0]; e.setData(h); e.updateElement(); e.fire('change'); }, descriptionToHtml(next));
        await sleep(1500);
        await page.locator('#save-announce').click({ timeout: 10000 });
        let saved = false;
        for (let t = 0; t < 12 && !saved; t++) { await sleep(2500); saved = /正常に保存しました/.test(await page.evaluate(() => document.body.innerText || '').catch(() => '')); }
        if (!saved) await stop('「正常に保存しました」を確認できない', 4);
        const after = await readDetails();
        if (!after?.html || descriptionLines(after.html).join('\n') !== want.join('\n')) await stop('保存後の読み直しで、内容紹介が新しい文と一致しない', 4);
        const moved = [...new Set([...Object.keys(before.others), ...Object.keys(after.others)])].filter((k) => before.others[k] !== after.others[k]);
        if (moved.length) await stop(`内容紹介のほかの欄が変わった: ${moved.join(', ')}（下書き保存済み・出版はしない）`, 4);
        await shot(page, 'desc-verified');
        console.log(`[desc] 下書き保存・読み直しで一致（${want.length} 行・ほかの ${Object.keys(before.others).length} 欄は変化なし）`);
      }
      if (!COMMIT_PUBLISH) { console.log('[done] 販売ページへ出すには --commit --commit-publish で再出版する'); await ctx.close(); process.exit(0); }
      const pub = await republishFromContent(page, contentUrl, { expectPrice: catalogBook.priceJpy, tag: 'desc' });
      if (!pub.ok) { console.error(`${pub.code === 4 ? 'FAIL' : 'ABORT'}: ${pub.reason}（内容紹介は下書き保存済み）`); await ctx.close(); process.exit(pub.code); }
      console.log(`[done] 内容紹介を差し替えて再出版: ${ID} / ${catalogBook.asin}（レビューへ・反映まで最大 72h） URL=${pub.url}`);
      await ctx.close(); process.exit(0);
    }

    if (MODE_UPDATE_COVER) {
      // 保存後の表紙欄は source_file_name が空に戻るため、差し替えの証拠はサムネイルの版で取る。
      // サムネイル URL のパス（…/DIGITAL_BOOK_THUMBNAIL）は版をまたいで同じで、versionId だけが変わる。
      const readCover = () => page.evaluate(() => {
        const visible = (id) => {
          const el = document.getElementById(id);
          return !!el && !el.classList.contains('a-hidden') && getComputedStyle(el).display !== 'none';
        };
        const src = document.querySelector('#data-assets-cover-file-upload-thumbnail')?.getAttribute('src') || '';
        let thumbKey = '';
        try { const u = new URL(src); thumbKey = `${u.pathname}?versionId=${u.searchParams.get('versionId') || ''}`; } catch {}
        return {
          filename: document.querySelector('#data-assets-cover-asset-filename')?.value || '',
          thumbKey,
          successVisible: visible('data-assets-cover-file-upload-success'),
          successText: (document.querySelector('#data-assets-cover-file-upload-success')?.innerText || '').replace(/\s+/g, ' ').trim(),
          failureVisible: visible('data-assets-cover-file-upload-failure'),
          failureText: (document.querySelector('#data-assets-cover-file-upload-failure')?.innerText || '').replace(/\s+/g, ' ').trim(),
        };
      });
      await page.waitForSelector('#data-assets-cover-file-upload-AjaxInput', { state: 'attached', timeout: 30000 });
      const beforeCover = await readCover();
      const bytes = statSync(book.cover).size;
      const sha256 = createHash('sha256').update(readFileSync(book.cover)).digest('hex');
      console.log(`[cover] 本棚照合 OK: ${ID} / ${catalogBook.asin} / 販売中 / titleId=${titleId}`);
      console.log(`[cover] 現在の表紙=${beforeCover.thumbKey || '(サムネイル無し)'}`);
      console.log(`[cover] 新表紙=${book.cover} / ${bytes} bytes / sha256=${sha256}`);
      if (!beforeCover.thumbKey) {
        console.error('ABORT: 現在の表紙サムネイルを読めない（差し替えを確かめられないため停止）');
        await shot(page, 'cover-thumb-fail'); await ctx.close(); process.exit(3);
      }
      if (!COMMIT) {
        console.log('[cover] dry-run 完了（--commit で表紙だけをアップロードして下書き保存、--commit-publish を足すと再出版まで）');
        await shot(page, 'cover-dry-run'); await ctx.close(); process.exit(0);
      }

      // 既存の成功表示はアップロード前から DOM に残るため、いったん不可視化して新しい表示だけを証拠にする。
      await page.evaluate(() => document.querySelector('#data-assets-cover-file-upload-success')?.classList.add('a-hidden'));
      await page.locator('#data-assets-cover-file-upload-AjaxInput').setInputFiles(book.cover);
      const selectedName = await page.locator('#data-assets-cover-file-upload-AjaxInput').evaluate((el) => el.files?.[0]?.name || '');
      if (selectedName !== basename(book.cover)) {
        console.error(`ABORT: ブラウザが新表紙を選択できていない（${selectedName || '空'}）`);
        await shot(page, 'cover-file-select-fail'); await ctx.close(); process.exit(4);
      }
      let coverState = 'timeout';
      for (let t = 0; t < 36; t++) {
        await sleep(5000);
        const st = await readCover();
        if (st.failureVisible) { coverState = `error: ${st.failureText}`; break; }
        // source_file_name はアップロード直後に入るかが未実測。入っているなら新表紙の名前であることを要求する。
        if (st.successVisible && /表紙のアップロードに成功しました/.test(st.successText) && (!st.filename || st.filename === basename(book.cover))) { coverState = 'ok'; break; }
        if (t % 6 === 0) console.log(`[cover] 表紙処理待ち… ${t * 5}s`);
      }
      await shot(page, 'cover-uploaded');
      if (coverState !== 'ok') {
        console.error(`ABORT: 表紙アップロード ${coverState}。保存せず停止`);
        await ctx.close(); process.exit(4);
      }
      console.log(`[cover] アップロード OK: ${basename(book.cover)}`);

      // 必須化された AI 申告が未回答なら同じページで埋める（後の出版で弾かれないように）
      if (!aiAnswered(await readAiDeclaration(page), book.aiDeclaration)) await fillAiDeclaration(page, book.aiDeclaration);
      await sleep(1000);
      const aff = await affirmUploadAnswers(page);
      console.log(`[cover] 回答の確認チェック: ${aff.found} 欄（今回チェック ${aff.clicked}）`);

      await page.locator('#save-announce').click({ timeout: 10000 });
      let saved = false;
      for (let t = 0; t < 12 && !saved; t++) { await sleep(2500); saved = /正常に保存しました/.test(await page.evaluate(() => document.body.innerText || '').catch(() => '')); }
      if (!saved) {
        console.error('ABORT: 「正常に保存しました」を確認できない');
        await shot(page, 'cover-save-fail'); await ctx.close(); process.exit(4);
      }
      await sleep(1500);

      if (!(await gotoTitleSetup(page, contentUrl))) {
        console.error('ABORT: 保存後の再読込で再認証が完了しなかった（表紙は下書き保存済み・差し替えは未確認）'); await ctx.close(); process.exit(4);
      }
      await page.waitForSelector('#data-assets-cover-file-upload-AjaxInput', { state: 'attached', timeout: 30000 });
      const afterCover = await readCover();
      if (!afterCover.thumbKey || afterCover.thumbKey === beforeCover.thumbKey) {
        console.error(`ABORT: 保存後の表紙サムネイルが変わっていない（before=${beforeCover.thumbKey} after=${afterCover.thumbKey || '(無し)'}）`);
        await shot(page, 'cover-verify-fail'); await ctx.close(); process.exit(4);
      }
      await shot(page, 'cover-verified');
      console.log(`[cover] 下書き保存・再読込で差し替えを確認: ${afterCover.thumbKey}`);

      if (!COMMIT_PUBLISH) {
        writeCatalogUploaded(ID, { cover: book.cover }, 'update-cover');
        console.log(`[done] 表紙差し替えを下書き保存: ${ID} / ${catalogBook.asin} / sha256=${sha256}（販売ページへの反映は --commit-publish で再出版）`);
        await ctx.close(); process.exit(0);
      }

      // 再出版（不可逆）。content で確認チェックを付け直し、価格ページで価格が catalog と一致することを確かめてから押す。
      const pub = await republishFromContent(page, contentUrl, { expectPrice: catalogBook.priceJpy, tag: 'cover' });
      if (!pub.ok) { console.error(`${pub.code === 4 ? 'FAIL' : 'ABORT'}: ${pub.reason}（表紙は下書き保存済み）`); await ctx.close(); process.exit(pub.code); }
      writeCatalogUploaded(ID, { cover: book.cover }, 'update-cover');
      console.log(`[done] 表紙差し替えを再出版: ${ID} / ${catalogBook.asin} / sha256=${sha256}（変更事項のレビューへ・反映まで最大 72h） URL=${pub.url}`);
      await ctx.close(); process.exit(0);
    }

    const bytes = statSync(book.epub).size;
    const sha256 = createHash('sha256').update(readFileSync(book.epub)).digest('hex');
    console.log(`[update] 本棚照合 OK: ${ID} / ${catalogBook.asin} / 販売中 / titleId=${titleId}`);
    console.log(`[update] 現在の原稿=${current.filename || '(不明)'} / 新原稿=${basename(book.epub)} / ${bytes} bytes / sha256=${sha256}`);
    if (!COMMIT) {
      console.log('[update] dry-run 完了（--commit で原稿だけをアップロードして下書き保存、--commit-publish を足すと再出版まで）');
      await shot(page, 'update-dry-run'); await ctx.close(); process.exit(0);
    }

    // 既存の成功表示はアップロード前から DOM に残るため、いったん不可視化して
    // 新しい処理完了表示だけを肯定証拠にする。KDP の uploader は fetch/XHR 以外の
    // 経路も使うため、特定 URL の response 待ちは完了判定に使わない。
    await page.evaluate(() => {
      const success = document.querySelector('#data-assets-interior-file-upload-success');
      if (success) success.classList.add('a-hidden');
    });
    await page.locator('#data-assets-interior-file-upload-AjaxInput').setInputFiles(book.epub);
    const selectedName = await page.locator('#data-assets-interior-file-upload-AjaxInput').evaluate((el) => el.files?.[0]?.name || '');
    if (selectedName !== basename(book.epub)) {
      console.error(`ABORT: ブラウザが新原稿を選択できていない（${selectedName || '空'}）`);
      await shot(page, 'update-file-select-fail'); await ctx.close(); process.exit(4);
    }
    console.log(`[update] 原稿ファイル選択 OK: ${selectedName}`);

    let uploadState = 'timeout';
    for (let t = 0; t < 120; t++) {
      await sleep(5000);
      const state = await page.evaluate(() => ({
        successVisible: (() => {
          const el = document.querySelector('#data-assets-interior-file-upload-success');
          return !!el && !el.classList.contains('a-hidden') && getComputedStyle(el).display !== 'none';
        })(),
        successText: (() => {
          const el = document.querySelector('#data-assets-interior-file-upload-success');
          return (el?.innerText || '').replace(/\s+/g, ' ').trim();
        })(),
        failureVisible: (() => {
          const el = document.querySelector('#data-assets-interior-file-upload-failure');
          return !!el && !el.classList.contains('a-hidden') && getComputedStyle(el).display !== 'none';
        })(),
        filename: document.querySelector('#data-assets-interior-asset-filename')?.value || '',
        status: document.querySelector('#data-assets-interior-asset-status-msg')?.value || '',
      }));
      if (state.failureVisible) { uploadState = 'error'; break; }
      if (state.successVisible && state.filename === basename(book.epub) && /原稿チェックが完了しました/.test(state.successText)) {
        uploadState = 'ok'; break;
      }
      if (t % 6 === 0) console.log(`[update] 原稿処理待ち… ${t * 5}s`);
    }
    await shot(page, 'update-uploaded');
    if (uploadState !== 'ok') {
      console.error(`ABORT: 原稿処理 ${uploadState}。保存せず停止`);
      await ctx.close(); process.exit(4);
    }

    // 必須化された AI 申告が未回答なら同じページで埋める（後の出版で弾かれないように）
    if (!aiAnswered(await readAiDeclaration(page), book.aiDeclaration)) await fillAiDeclaration(page, book.aiDeclaration);

    await page.locator('#save-announce').click({ timeout: 10000 });
    let saved = false;
    for (let t = 0; t < 12; t++) {
      await sleep(2500);
      const saveText = await page.evaluate(() => document.body.innerText || '').catch(() => '');
      if (/正常に保存しました/.test(saveText)) { saved = true; break; }
    }
    if (!saved) {
      console.error('ABORT: 「正常に保存しました」を確認できない');
      await shot(page, 'update-save-fail'); await ctx.close(); process.exit(4);
    }
    await sleep(1500);

    // 保存後に同じ content URL を再読込し、タイトルと処理完了状態を再確認する。
    await page.goto(contentUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('#data-assets-interior-asset-filename', { state: 'attached', timeout: 30000 });
    const verified = await page.evaluate(() => ({
      title: (document.querySelector('#data-title-text')?.textContent || '').trim(),
      hiddenTitle: document.querySelector('input[name="data[title]"]')?.value || '',
      filename: document.querySelector('#data-assets-interior-asset-filename')?.value || '',
      status: document.querySelector('#data-assets-interior-asset-status-msg')?.value || '',
    }));
    if (verified.title !== book.title || verified.hiddenTitle !== book.title || verified.filename !== basename(book.epub) || !/原稿チェックが完了しました/.test(verified.status)) {
      console.error(`ABORT: 保存後の再検証に失敗（${JSON.stringify(verified)}）`);
      await shot(page, 'update-verify-fail'); await ctx.close(); process.exit(4);
    }
    await shot(page, 'update-verified');
    writeCatalogUploaded(ID, { epub: book.epub }, 'update-manuscript');
    if (!COMMIT_PUBLISH) {
      console.log(`[done] 原稿差し替えを下書き保存: ${ID} / ${catalogBook.asin} / ${verified.filename} / sha256=${sha256}（販売ページへの反映は --commit-publish で再出版）`);
      await ctx.close(); process.exit(0);
    }
    // 再出版（不可逆）。表紙差し替えと同じ手順（content で確認チェック → 価格の検証 → 出版）。DN-1310
    const pub = await republishFromContent(page, contentUrl, { expectPrice: catalogBook.priceJpy, tag: 'update' });
    if (!pub.ok) { console.error(`${pub.code === 4 ? 'FAIL' : 'ABORT'}: ${pub.reason}（原稿は下書き保存済み）`); await ctx.close(); process.exit(pub.code); }
    console.log(`[done] 原稿差し替えを再出版: ${ID} / ${catalogBook.asin} / ${verified.filename} / sha256=${sha256}（変更事項のレビューへ・反映まで最大 72h） URL=${pub.url}`);
    await ctx.close(); process.exit(0);
  }

  // ═══ MODE: --sync-status（catalog 駆動でタイトル検索し {asin,status,提出日} を取得）════
  //
  // 旧実装は「本棚を列挙して突合」だったが、2026-07-30 の実測で**壊れていた**:
  //   - 本棚はページネーションで**先頭10冊しか DOM に存在しない**（live 33 冊の口座で 10 件しか拾えない）
  //   - `title-setup/kindle/` の ID は 13〜14 桁の**内部タイトルID**（例 YJ0R3ZX4TJV）で ASIN ではない
  //     → 出力 20 件のうち 10 件が著者ID様のゴミ・title は空文字
  // 「全部数えて突合」をやめ「catalog の各冊について本棚に問う」へ反転する。catalog が対象の
  // 真実源なので、ページネーションにも本棚の総数にも左右されない。
  //
  // 行構造（実測）: 検索後の `tr.mt-row` のうち `著:` を含む行が書籍行で、
  //   「<タイトル> 著: doboku-note Kindle 本 <状態> 提出日: YYYY年M月D日 ¥価格 … ASIN: B0XXXXXXXX」
  //   を1行に持つ。タイトルは UI 上「…」で省略されるため前方一致でしか照合できない。
  if (MODE_SYNC) {
    const books = readCatalog()?.books;
    if (!books || !books.length) { console.error('ABORT: catalog を読めない（検査不成立）'); await ctx.close(); process.exit(1); }

    const searchOne = async (title) => {
      const input = page.locator('#podbookshelftable-search-input');
      if (!(await input.count())) return { err: '検索窓なし' };
      await input.first().fill('');
      await input.first().fill(title);
      await page.keyboard.press('Enter');
      await sleep(3200);
      return await page.evaluate(() => {
        const STAT = /下書き|レビュー中|販売中|ブロック|出版準備中|非公開/;
        const rows = [...document.querySelectorAll('tr.mt-row')]
          .map((tr) => ({ t: (tr.textContent || '').replace(/\s+/g, ' ').trim(), tr }))
          // 出版直後の「レビュー中」は ASIN がまだ発番されない。ASIN か「下書き」でしか
          // 行を拾わないと、この状態の本が丸ごと消えて found:false になる（＝本棚に無い、と
          // 誤読して重複作成しかねない。2026-08-03 に f-09 で実測）。状態語も行の根拠に加える。
          .filter(({ t }) => t.includes('著:') && (/ASIN:\s*B0[0-9A-Z]{8}/.test(t) || STAT.test(t)));
        return rows.map(({ t, tr }) => ({
          shelfTitle: t.split('著:')[0].trim().slice(0, 80),
          asin: (t.match(/ASIN:\s*(B0[0-9A-Z]{8})/) || [])[1] || null,
          status: (t.match(STAT) || [])[0] || null,
          submittedAt: (t.match(/提出日:\s*([0-9]{4}年[0-9]{1,2}月[0-9]{1,2}日)/) || [])[1] || null,
          // 保存済みで未出版の変更（原稿差し替え等）。次の出版（--set-price 含む）で一緒に公開される。
          pendingChanges: /未出版の変更あり/.test(t),
          // title-setup の内部ID（--set-price / --publish-only の宛先。catalog.draftAsin に書き戻す）
          titleId: (([...tr.querySelectorAll('a[href*="title-setup/kindle/"]')].map((a) => (a.getAttribute('href').match(/title-setup\/kindle\/([A-Z0-9]+)/) || [])[1]).find(Boolean)) || null),
          // 本棚行の表示価格。UI で手動改定すると catalog/spec と割れるので必ず持ち帰る。
          priceJpy: (() => { const m = t.match(/¥\s*([0-9][0-9,]*)/); return m ? Number(m[1].replace(/,/g, '')) : null; })(),
        }));
      });
    };

    // 期待値は **catalog から先に確定**させる。結果側から数えると、検索が全滅したときに
    // 「ASIN 既知 0 件」になって不成立判定をすり抜ける（2026-07-30 の故障注入で実際に緑を返した）。
    const expectedKnown = books.filter((b) => b.title && b.asin).length;

    const items = [];
    for (const b of books) {
      if (!b.title) continue;
      const rows = await searchOne(b.title);
      if (rows.err) { items.push({ id: b.id, found: false, err: rows.err, catalogAsin: b.asin ?? null, catalogStatus: b.status }); continue; }
      // 検索は部分一致なので別の本を1行だけ返すこともある。ID または表示タイトルで確定する。
      const mine = selectShelfRow(b, rows);
      items.push({
        id: b.id, title: b.title.slice(0, 50), found: !!mine,
        asin: mine?.asin ?? null, status: mine?.status ?? null, submittedAt: mine?.submittedAt ?? null,
        catalogAsin: b.asin ?? null, catalogStatus: b.status,
        livePriceJpy: mine?.priceJpy ?? null, catalogPriceJpy: b.priceJpy ?? null,
        priceMatch: mine?.priceJpy != null && b.priceJpy != null ? mine.priceJpy === b.priceJpy : null,
        asinMatch: mine?.asin && b.asin ? mine.asin === b.asin : null,
        pendingChanges: mine?.pendingChanges ?? null, titleId: mine?.titleId ?? null,
        ambiguous: !mine && rows.length > 1 ? rows.length : undefined,
      });
    }

    // 自己検証: catalog に ASIN がある本を検索で再現できたか。1件も再現できないなら検索経路が
    // 壊れており「見つからない」は「存在しない」の証拠にならない＝緑を返さない（CLAUDE.md §9）。
    const known = items.filter((i) => i.catalogAsin);
    const repro = known.filter((i) => i.asinMatch === true);
    const mismatch = known.filter((i) => i.asinMatch === false);
    const errs = items.filter((i) => i.err);
    console.log(`[sync] 検査 ${items.length} 冊（catalog 駆動）／ASIN 既知 ${expectedKnown} 件のうち再現 ${repro.length} 件${errs.length ? `／取得エラー ${errs.length} 件` : ''}`);
    // 価格ドリフト（UI で手動改定すると catalog/spec と割れる）。比較できた件数も必ず出す。
    const priced = items.filter((i) => i.priceMatch !== null);
    const priceDrift = priced.filter((i) => i.priceMatch === false);
    console.log(`[sync] 価格突合 ${priced.length} 冊（比較不能 ${items.length - priced.length} 冊）／不一致 ${priceDrift.length} 件`);
    for (const i of priceDrift) console.log(`   PRICE DRIFT ${i.id}: live ¥${i.livePriceJpy} ≠ catalog ¥${i.catalogPriceJpy}`);
    const pending = items.filter((i) => i.pendingChanges);
    console.log(`[sync] 未出版の変更あり ${pending.length} 冊${pending.length ? `: ${pending.map((i) => i.id).join(', ')}（次の出版・--set-price で一緒に公開される）` : ''}`);
    // 内部ID の欠けを本棚から補完（--set-price の前提。ASIN 一致の行だけを信用する）
    for (const i of items) if (i.titleId && i.asinMatch === true && !books.find((b) => b.id === i.id)?.draftAsin) setDraftAsin(i.id, i.titleId);
    writeSync(1, JSON.stringify(items, null, 2) + '\n');
    writeFileSync(join(TMP, 'kdp-sync-status.json'), JSON.stringify(items, null, 2) + '\n');
    console.log('[sync] .tmp/kdp-sync-status.json に保存（kdp-operator が catalog と突合）');
    await ctx.close();
    // 判定は **catalog 由来の expectedKnown** で行う（items 由来だと全滅時に 0/0 で緑になる）。
    if (expectedKnown > 0 && repro.length === 0) {
      console.error(`\n[sync] ✗ 検査不成立: ASIN 既知 ${expectedKnown} 件を1件も再現できない＝検索経路が壊れている。`);
      console.error('  この状態の found=false は「本棚に無い」の証拠にならないので、重複判定に使わないこと。');
      process.exit(1);
    }
    if (fetchFailDominant(errs.length, items.length)) {
      console.error(`\n[sync] ✗ 検査不成立: ${items.length} 冊中 ${errs.length} 冊で取得エラー（${errs[0].err}）。`);
      process.exit(1);
    }
    if (mismatch.length) {
      console.error(`\n[sync] ✗ ASIN 不一致 ${mismatch.length} 件（catalog と本棚がずれている）:`);
      for (const m of mismatch) console.error(`  ${m.id} catalog=${m.catalogAsin} 本棚=${m.asin}`);
      process.exit(1);
    }
    if (priceDrift.length) {
      console.error(`\n[sync] ✗ 価格ドリフト ${priceDrift.length} 件。KDP 側が正なら catalog/spec を直し、catalog が正なら --set-price --commit で KDP を直す。`);
      process.exit(1);
    }
    process.exit(0);
  }

  // セレクトの管理画面を 1 冊分開いて読む（登録中なら「登録の管理」を開いたまま返す）。再認証を求められたら null
  const readSelect = async (b) => {
    await page.goto(`https://kdp.amazon.co.jp/action/bookshelf.kindlepromotions/title-setup/${b.draftAsin}/promotion-manager`, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
    if (/\/ap\/signin/.test(page.url())) { console.error(`ABORT: KDP が再認証を要求（${b.id}）→ npm run auth:login -- --service kdp`); return null; }
    const body = () => page.evaluate(() => document.body.innerText || '').catch(() => '');
    let text = '';
    for (let t = 0; t < 15 && !/登録ステータス|^KDP セレクトに登録$/m.test(text); t++) { await sleep(1000); text = await body(); }
    const pick = (re) => (text.match(re) || [])[1]?.trim() ?? null;
    const status = pick(/登録ステータス:\s*([^\n]+)/) ?? (/^KDP セレクトに登録$/m.test(text) ? '未登録' : null); // 未登録の本はステータスの行が無く「登録」ボタンだけが出る
    // 自動更新の欄は「登録の管理」を開くまで中身が入らない（閉じたままだと常に未チェックに見える・2026-12-22 実測）。
    // 開いて読むだけで保存は押さない。欄が見えなければ null（＝読めない）にし、オフと混ぜない。
    let autoRenew = null, cancelUntil = null; // 登録直後（3 日）は自動更新の欄が無く、取り消しの期限だけが出る
    if (status && /登録中/.test(status)) {
      // Amazon のボタンは文字の上に透明な input が重なり、文字へのクリックは届かない。同じ .a-button の中の input / button を押す
      const manage = page.locator('.a-button', { hasText: /^\s*KDP セレクトへの登録の管理\s*$/ }).first();
      await manage.locator('input, button, a').first().click({ timeout: 5000 }).catch((e) => console.log(`[select] ${b.id} 登録の管理を開けない: ${String(e.message).split('\n')[0]}`));
      const box = page.locator('#exclusivityRenewalCheckBox');
      for (let t = 0; t < 8 && autoRenew === null && !cancelUntil; t++) {
        await sleep(1000);
        if (await box.isVisible().catch(() => false)) { await sleep(1500); autoRenew = await box.isChecked().catch(() => null); }
        else if (await page.locator('#exclusivityOptOutCheckBox').isVisible().catch(() => false)) cancelUntil = ((await body()).match(/登録のキャンセルは\s*(\d+月\s*\d+,\s*\d{4}\s*P[DS]T)/) || [])[1] ?? null;
      }
    }
    return { id: b.id, asin: b.asin ?? null, status, start: pick(/期間の開始日:\s*([^\n]+)/), end: pick(/期間の終了日:\s*([^\n]+)/), autoRenew, cancelUntil };
  };

  // ═══ MODE: --select-status（KDP セレクトの管理画面を冊ごとに開いて読む・保存は押さない）════
  if (MODE_SELECT) {
    const only = (getArg('--ids') || '').split(',').map((x) => x.trim()).filter(Boolean);
    const books = (readCatalog()?.books || []).filter((b) => b.draftAsin && (only.length ? only.includes(b.id) : ['live', 'in_review'].includes(b.status)));
    if (!books.length) { console.error('ABORT: 対象の本が無い（検査不成立）'); await ctx.close(); process.exit(1); }
    const items = [];
    for (const b of books) {
      const it = await readSelect(b);
      if (!it) break;
      if (only.length === 1) await shot(page, 'select');
      items.push(it);
      console.log(`[select] ${b.id} ${it.status ?? '読めず'} / ${it.start ?? '-'} 〜 ${it.end ?? '-'} / 自動更新 ${it.autoRenew === null ? (it.cancelUntil ? `欄なし（${it.cancelUntil} まで取り消し可）` : it.status === '未登録' ? '-' : '読めず') : it.autoRenew ? 'オン' : 'オフ'}`);
    }
    writeFileSync(join(TMP, 'kdp-select-status.json'), JSON.stringify(items, null, 2) + '\n');
    const bad = items.filter((i) => !i.status || (/登録中/.test(i.status) && i.autoRenew === null && !i.cancelUntil));
    console.log(`[select] 対象 ${books.length} 冊・読めた ${items.length - bad.length} 冊${bad.length ? `・読めない欄あり ${bad.map((i) => i.id).join(', ')}` : ''} → .tmp/kdp-select-status.json`);
    await ctx.close();
    process.exit(items.length === books.length && !bad.length ? 0 : 1);
  }

  // ═══ MODE: --select-renewal-off（販売停止の本の自動更新をオフにして保存・開き直して確かめる）════
  if (MODE_SELECT_OFF) {
    const ids = (getArg('--ids') || '').split(',').map((x) => x.trim()).filter(Boolean);
    const all = readCatalog()?.books || [];
    const books = ids.map((id) => all.find((b) => b.id === id));
    // 販売中の本の自動更新は印税と読み放題に効くので、このモードでは触らない
    const ng = ids.filter((_, i) => !books[i]?.draftAsin || books[i].status !== 'unpublished');
    if (!ids.length || ng.length) { console.error(`ABORT: --ids に販売停止（unpublished）の本だけを指定する${ng.length ? `: ${ng.join(', ')}` : ''}`); await ctx.close(); process.exit(1); }
    let done = 0;
    for (const b of books) {
      const before = await readSelect(b);
      if (before?.status !== '登録中' || before.autoRenew === null) { console.error(`[select-off] ${b.id} 自動更新の欄を読めない（${before?.status ?? '不明'}）→ 停止`); break; }
      if (!before.autoRenew) { console.log(`[select-off] ${b.id} 既にオフ`); done++; continue; }
      if (!COMMIT) { console.log(`[select-off] ${b.id} オン → オフにする予定（dry-run・${before.end} まで登録は続く）`); done++; continue; }
      await page.locator('#exclusivityRenewalCheckBox').uncheck({ timeout: 5000 });
      const save = page.locator('.a-popover:visible .a-button:visible', { hasText: /^\s*保存\s*$/ });
      if (await save.count() !== 1) { console.error(`[select-off] ${b.id} 保存ボタンを 1 つに決められない → 停止`); break; }
      await save.locator('input, button, a').first().click({ timeout: 5000 });
      await sleep(4000);
      const after = await readSelect(b);
      if (after?.autoRenew !== false) { console.error(`[select-off] ${b.id} 保存後もオフを確かめられない（${JSON.stringify(after)}）→ 停止`); await shot(page, 'select-off-fail'); break; }
      console.log(`[select-off] ${b.id} オフにした（${after.end} で終了・開き直して確認）`);
      done++;
    }
    console.log(`[select-off] 対象 ${books.length} 冊・${COMMIT ? '完了' : '確認'} ${done} 冊`);
    await ctx.close();
    process.exit(done === books.length ? 0 : 1);
  }

  // ═══ MODE: --list-drafts（本棚を .tmp へ・読み取りのみ）════
  if (MODE_LIST) {
    await sleep(2000);
    writeFileSync(join(TMP, 'kdp-bookshelf.html'), await page.content());
    await shot(page, 'bookshelf-list');
    console.log('[list] .tmp/kdp-bookshelf.html + スクショ保存');
    // 本棚で「下書き」と表示された本を、catalog で守る本（出版停止・ASIN あり）と分けて出す（削除候補に混ぜない）
    const cards = await page.evaluate(() => {
      const out = [];
      const seen = new Set();
      for (const link of document.querySelectorAll('a[href*="B0"], a[href*="title-setup"]')) {
        const asin = ((link.getAttribute('href') || '').match(/(B0[0-9A-Z]{8})/) || [])[1];
        if (!asin || seen.has(asin)) continue;
        let el = link;
        for (let d = 0; d < 12 && el; d++) {
          const t = el.textContent || '';
          const st = (t.match(/下書き|レビュー中|販売中/) || [])[0];
          if (st) { out.push({ asin, status: st }); seen.add(asin); break; }
          el = el.parentElement;
        }
      }
      return out;
    });
    const drafts = cards.filter((c) => c.status === '下書き').map((c) => c.asin);
    const catalog = readCatalog();
    if (!catalog?.books?.length) {
      console.log(`[list] 本棚の下書き ${drafts.length} 件（catalog を読めないので、削除してよいかは判定しない）`);
    } else {
      const part = partitionDraftDeletion(drafts, catalog.books);
      console.log(`[list] 本棚の本 ${cards.length} 件を読取 / 下書き表示 ${drafts.length} 件 → 削除候補 ${part.deletable.length} 件・削除しない ${part.protected.length} 件`);
      for (const k of part.protected) console.log(`  [保護] ${k.asin} ${k.id}: ${k.reason}（KDP 上は下書きに見えるが削除しない）`);
      for (const a of part.deletable) console.log(`  [削除候補] ${a}`);
    }
    await ctx.close();
    process.exit(0);
  }

  // ═══ MODE: --delete-drafts <ASIN,...>（下書きのみ・1件ずつ・下書きassert）════
  if (MODE_DELETE) {
    const requested = (getArg('--delete-drafts') || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!requested.length) { console.error('ABORT: --delete-drafts <ASIN,...> 必要'); await ctx.close(); process.exit(1); }
    // 安全弁: catalog で出版停止（unpublished）か ASIN を持つ本は、KDP 上で「下書き」に見えても消さない（2026-10-22）。
    // catalog を読めなければ守る本を判定できないので、1 件も消さずに止める（fail-closed）。
    const catalog = readCatalog();
    if (!catalog?.books?.length) { console.error('ABORT: catalog を読めない（出版停止・ASIN ありの本を判定できない）→ 削除しない'); await ctx.close(); process.exit(1); }
    const { deletable: list, protected: kept } = partitionDraftDeletion(requested, catalog.books);
    console.log(`[del] 指定 ${requested.length} 件 → 削除対象 ${list.length} 件・catalog の保護で除外 ${kept.length} 件`);
    for (const k of kept) console.log(`[del] 除外 ${k.asin} ${k.id}: ${k.reason}（KDP 上は下書きに見えても削除しない）`);
    for (const asin of list) {
      console.log(`[del] ${asin} …`);
      await page.goto('https://kdp.amazon.co.jp/ja_JP/bookshelf', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(4000);
      const info = await page.evaluate((a) => {
        const link = document.querySelector(`a[href*="${a}"]`);
        if (!link) return { err: 'link not found' };
        let el = link;
        for (let d = 0; d < 12 && el; d++) {
          const t = el.textContent || '';
          if (/下書き|レビュー中|販売中/.test(t)) {
            const btn = el.querySelector('button[id*="actions"], button[aria-haspopup], .a-button-dropdown button');
            return { status: (t.match(/下書き|レビュー中|販売中/) || [])[0], btnId: btn ? btn.id : null };
          }
          el = el.parentElement;
        }
        return { err: 'card not found' };
      }, asin);
      if (info.status !== '下書き') { console.log(`[del] SKIP ${asin}: 下書きでない（${info.status || info.err}）＝安全弁で保護`); continue; }
      let opened = false;
      if (info.btnId) { try { await page.locator(`#${info.btnId.replace(/([[\].:])/g, '\\$1')}`).click({ timeout: 5000 }); opened = true; } catch {} }
      if (!opened) { console.log(`[del] SKIP ${asin}: アクションメニューを開けず`); continue; }
      await sleep(2000);
      let clicked = false;
      try { const l = page.getByText('電子書籍の削除', { exact: true }).last(); if (await l.count()) { await l.click({ timeout: 5000 }); clicked = true; } } catch {}
      if (!clicked) { console.log(`[del] SKIP ${asin}: 削除メニュー無し`); await page.keyboard.press('Escape').catch(() => {}); continue; }
      await sleep(2500);
      let ok = false;
      try { const btns = page.locator('button:visible', { hasText: 'OK' }); const n = await btns.count(); for (let i = n - 1; i >= 0; i--) { try { await btns.nth(i).click({ timeout: 3000 }); ok = true; break; } catch {} } } catch {}
      if (!ok) { try { await page.getByRole('button', { name: 'OK' }).last().click({ timeout: 5000 }); ok = true; } catch {} }
      await sleep(5000);
      await page.goto('https://kdp.amazon.co.jp/ja_JP/bookshelf', { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(3500);
      const still = await page.locator(`a[href*="${asin}"]`).count();
      console.log(`[del] ${asin}: ` + (still === 0 ? '削除完了' : `WARN まだ存在（${still}）`));
    }
    await ctx.close();
    process.exit(0);
  }

  // ═══ MODE: --dump --asin <ASIN> --page <details|content|pricing>（UI変更時の較正）════
  if (MODE_DUMP) {
    const asin = getArg('--asin');
    const pg = getArg('--page') || 'details';
    if (!asin) { console.error('ABORT: --dump には --asin 必要'); await ctx.close(); process.exit(1); }
    await page.goto(`https://kdp.amazon.co.jp/ja_JP/title-setup/kindle/${asin}/${pg}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(5000);
    console.log('[dump] URL: ' + page.url());
    writeFileSync(join(TMP, `${K(ID)}-dump-${pg}.html`), await page.content());
    for (let s = 0; s < 6; s++) { await page.evaluate((y) => window.scrollTo(0, y), 700 * s), await sleep(800), await shot(page, `dump-${pg}-${s}`); }
    console.log(`[dump] .tmp/${K(ID)}-dump-${pg}.html + スクショ6枚`);
    await ctx.close();
    process.exit(0);
  }

  // ═══ MODE: --diag-category（カテゴリーカスケードの実候補を実測・A/E系末端較正）════
  if (MODE_DIAG_CAT) {
    const asin = getArg('--asin');
    if (asin) await page.goto(`https://kdp.amazon.co.jp/ja_JP/title-setup/kindle/${asin}/details`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForSelector('#data-title', { timeout: 30000 }).catch(() => {});
    await sleep(1500);
    // 既存ドラフト（カテゴリー設定済みの再オープン）は「カテゴリーを編集」、未設定の新規は
    // 「カテゴリーを選択」。両方試す（2026-08-28・保存済みドラフトで前者のみ出ることを実測）。
    for (const sel of ['button:has-text("カテゴリーを編集")', 'button:has-text("カテゴリーを選択")', 'text=カテゴリーを選択']) {
      try { const l = page.locator(sel); if (await l.count()) { await l.first().click({ timeout: 8000 }); break; } } catch {}
    }
    await sleep(3000);
    const dumpSelects = async (tag) => {
      const info = await page.evaluate(() => Array.from(document.querySelectorAll('select[name^="react-aui-"]')).map((s, i) => ({ i, value: (s.selectedOptions[0] || {}).text || '', opts: Array.from(s.options).map((o) => o.text).slice(0, 30) })));
      console.log(`[diag] selects (${tag})`); info.forEach((s) => console.log(`   [${s.i}] "${s.value}" :: ${s.opts.join(' / ')}`));
    };
    const dumpLeafBoxes = async (tag) => {
      const boxes = await page.evaluate(() => Array.from(document.querySelectorAll('input[type="checkbox"]')).map((c) => {
        const lab = c.closest('label') || document.querySelector(`label[for="${c.id}"]`) || c.parentElement;
        return { label: (lab ? lab.innerText : '').trim().slice(0, 60), checked: c.checked };
      }).filter((b) => b.label));
      console.log(`[diag] 「場所」候補 (${tag}): ${boxes.length} 件`); boxes.forEach((b) => console.log(`   [${b.checked ? 'x' : ' '}] ${b.label}`));
    };
    // Playwright の selectOption() は native の change イベントしか発火せず、この KDP の
    // カスケード select（React 制御コンポーネント）では選択が反映されないことがある
    // （保存済みドラフト再オープン時に実測・2026-08-28 g-01 の較正で発覚）。native value
    // setter + change/input dispatch で確実に切り替える（保存ボタンは押さない＝読み取り専用）。
    const pickNative = async (lvl, label) => {
      const r = await page.evaluate(([i, l]) => {
        const sel = document.querySelectorAll('select[name^="react-aui-"]')[i];
        if (!sel) return 'select なし';
        const opt = Array.from(sel.options).find((o) => o.text === l);
        if (!opt) return `option なし (候補: ${Array.from(sel.options).map((o) => o.text).join('/')})`;
        const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(sel), 'value').set;
        setter.call(sel, opt.value);
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        return 'ok';
      }, [lvl, label]);
      console.log(`[diag] L${lvl} <- ${label}: ${r}`);
      await sleep(2500);
    };
    await dumpSelects('open');
    await dumpLeafBoxes('open');
    const dd = (book?.catDropdowns) || ['Kindle本', '資格・検定・就職', '建築・土木'];
    for (let i = 0; i < dd.length; i++) await pickNative(i, dd[i]);
    await dumpSelects('after-cascade');
    await dumpLeafBoxes('after-cascade');
    console.log('[diag] ↑ 「場所」候補一覧の leaf 名を config の categoryPaths[track].leaf に設定せよ（保存はしていない）');
    await shot(page, 'diag-category');
    await ctx.close();
    process.exit(0);
  }

  // ═══ MODE: --set-price（既刊の価格改定。価格ページ直行で JP 価格だけ差し替える）════
  // 用途: LIVE 済みの本の値付けを変える。既定は dry-run（現在値・目標値・AI 申告の要否を出すだけ）で、
  //   実際の保存は --commit が要る（収益アカウントの公開価格を変えるため）。
  // 価格の真実源は spec の price（spec の無い A 系は catalog.priceJpy）。成功時に catalog を書き戻す。
  // 出版は保存済みの未出版変更（原稿差し替え等）も一緒に公開する。本棚の「未出版の変更あり」は
  //   --sync-status が一覧化するので、中身を把握してから実行する。
  if (MODE_SET_PRICE) {
    const row = readCatalogRow(ID);
    const tid = getArg('--asin') || row?.draftAsin;
    if (!tid) { console.error(`ABORT: ${ID} の draftAsin（title-setup の内部ID）が catalog に無い`); await ctx.close(); process.exit(1); }
    // catalog.royalty ＝ 日本（Amazon.co.jp）の実効レート。プランのラジオ値ではない。
    const wantRoy = ROYALTY_RADIO[row?.royalty ?? 0.7];
    if (!wantRoy) { console.error(`ABORT: catalog.royalty=${row?.royalty} を KDP の選択肢に対応づけられない`); await ctx.close(); process.exit(1); }

    // 必須化された AI 申告が未回答だと出版が弾かれるため、価格に触る前に埋めて下書き保存する。
    let aiState;
    try { aiState = await ensureAiDeclarationSaved(page, tid, book.aiDeclaration, { commit: COMMIT }); }
    catch (e) { console.error('ABORT: ' + e.message); await shot(page, 'price-ai-fail'); await ctx.close(); process.exit(3); }
    console.log(`[price] AI 申告: ${aiState}${aiState === 'needed' ? '（--commit で config の値を入れて下書き保存する）' : ''}`);

    await page.goto(`https://kdp.amazon.co.jp/ja_JP/title-setup/kindle/${tid}/pricing`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(6000);
    if (!/\/pricing/i.test(page.url())) { console.error('ABORT: 価格ページに到達できず URL=' + page.url()); await shot(page, 'price-nav-fail'); await ctx.close(); process.exit(3); }

    const PRICE_SEL = 'input[name="data[digital][channels][amazon][JP][price_vat_inclusive]"]';
    // roy はラジオ（プラン）、jpRate は Amazon.co.jp 行の実効レート。KDP セレクト未登録だと
    // ラジオが 70% でも日本は 35% になる（2026-09-23 d-00 実測: ラジオ 70%・JP 行 35%・¥1,250 で ¥398）。
    const readState = () => page.evaluate((sel) => {
      // 価格グリッドは div 描画で、行は data-potter-pricing-grid-marketplace-name="JP" の箱
      const jpRow = document.querySelector('[data-potter-pricing-grid-marketplace-name="JP"]');
      const jpRate = ((jpRow?.innerText || '').match(/(35|70)%/) || [])[1] || '';
      return {
        roy: (document.querySelector('input[name="data[digital][royalty_rate]-radio"]:checked') || {}).value || '',
        price: (document.querySelector(sel) || {}).value || '',
        jpRate,
      };
    }, PRICE_SEL);
    const before = await readState();
    console.log(`[price] ${ID} (${tid}) 現在: ロイヤリティ=${before.roy}（日本の実効 ${before.jpRate || '不明'}%）/ JP価格=${before.price} → 目標 ¥${book.price}（期待ロイヤリティ ${wantRoy}）`);
    if (before.jpRate && `${before.jpRate}_PERCENT` !== wantRoy) {
      console.error(`ABORT: 日本の実効レートが ${before.jpRate}% で catalog.royalty（${wantRoy}）と違う。KDP セレクト登録状態を確認し、catalog.royalty と価格を決め直してから再実行`);
      await ctx.close(); process.exit(3);
    }
    if (!before.price) { console.error('ABORT: 現在価格を読めず（UI 変更の可能性）'); await shot(page, 'price-read-fail'); await ctx.close(); process.exit(3); }
    if (String(before.price) === String(book.price)) {
      console.log('[price] 既に目標価格。変更不要');
      if (COMMIT && row?.priceJpy !== book.price) writeCatalogPrice(ID, book.price, row?.priceJpy);
      await ctx.close(); process.exit(0);
    }
    const p = page.locator(PRICE_SEL);
    await p.scrollIntoViewIfNeeded(); await p.fill(String(book.price)); await p.press('Tab');
    await sleep(3000);
    const after = await readState();
    if (!COMMIT) {
      // 入力欄に入れただけ（保存しない）。KDP が計算した日本の実効レートを事前に見せる
      console.log(`[price] dry-run: ¥${book.price} を入れた場合の日本の実効レート=${after.jpRate || '読めず'}%（保存せず終了。--commit で保存）`);
      await ctx.close(); process.exit(`${after.jpRate}_PERCENT` === wantRoy ? 0 : 3);
    }
    // 判定は日本の実効レートで行う（KDP セレクト外の本はラジオ 70% のまま日本だけ 35% になる）
    if (String(after.price) !== String(book.price) || `${after.jpRate}_PERCENT` !== wantRoy) {
      console.error(`ABORT: 入力が反映されない、またはロイヤリティが期待と違う（価格=${after.price} ロイヤリティ=${after.roy} 日本の実効=${after.jpRate || '読めず'}%）→ 保存せず停止`);
      if (after.jpRate && `${after.jpRate}_PERCENT` !== wantRoy) console.error('  日本の実効レートが違う＝KDP セレクト未登録の可能性。catalog.royalty と価格を決め直す');
      await shot(page, 'price-fill-fail'); await ctx.close(); process.exit(3);
    }
    console.log('[price] 保存: 「Kindle本を出版」クリック…');
    let clicked = false;
    for (const sel of ['#save-and-publish', '#save-and-publish-announce', 'button:has-text("Kindle 本を出版")', 'button:has-text("Kindle本を出版")']) {
      try { const l = page.locator(sel); if (await l.count()) { await l.first().scrollIntoViewIfNeeded(); await l.first().click({ timeout: 10000 }); clicked = true; break; } } catch {}
    }
    if (!clicked) { console.error('ABORT: 出版ボタンが見つからない（価格は未保存）'); await shot(page, 'price-btn-fail'); await ctx.close(); process.exit(3); }
    const outcome = await readPublishOutcome(page);
    await shot(page, 'price-saved');
    if (!outcome.ok) {
      console.error(`FAIL: 出版されていない（URL=${outcome.url}）${outcome.errors.length ? '\n  エラー: ' + outcome.errors.join(' / ') : '（価格ページに留まったまま）'}`);
      for (const f of outcome.fields) console.error(`  欄: ${f.name || '(名前なし)'} … ${f.near}`);
      try { await page.screenshot({ path: join(TMP, `${K(ID)}-price-fail-full.png`), fullPage: true }); console.error(`  全体スクショ: .tmp/${K(ID)}-price-fail-full.png`); } catch {}
      await ctx.close(); process.exit(4);
    }
    console.log(`[price] OK ¥${before.price} → ¥${book.price}（変更事項のレビューへ・反映まで最大 72h） URL=${outcome.url}`);
    writeCatalogPrice(ID, book.price, before.price);
    await ctx.close();
    process.exit(0);
  }

  // ═══ MODE: --publish-only（設定済みドラフトを価格ページ直行で出版・詳細/カテゴリーに触れない）════
  // 用途: 下書き保存済み(price/royalty/content 完了)の draftAsin を LIVE 化。resume の
  // 詳細/カテゴリー再操作(ハング要因)を回避。出版は不可逆ゆえ価格/ロイヤリティを検証してから押す。
  if (MODE_PUBLISH_ONLY) {
    const asin = getArg('--asin') || getDraftAsin(ID);
    if (!asin) { console.error(`ABORT: --publish-only には draftAsin が必要（catalog に ${ID} の draftAsin 無し／--asin 指定可）`); await ctx.close(); process.exit(1); }
    // 価格ページへ直行せず content を経由する。原稿・表紙を下書き保存したまま未出版の本は、content で
    // 「回答が正しいことを確認」を付け直さないと出版で「この項目は必須です」×2 になる（2026-11-27 c-I・DN-1310）。
    // 変更の無い下書きでは確認欄が 0 件で、「保存して続行」でそのまま価格ページへ進む。
    if (!COMMIT_PUBLISH) {
      console.log('[pub] --publish-only は --commit-publish が無いと出版しない（不可逆のため）。終了');
      await ctx.close(); process.exit(0);
    }
    const pub = await republishFromContent(page, `https://kdp.amazon.co.jp/ja_JP/title-setup/kindle/${asin}/content`, { expectPrice: book.price, expectRoyalty: '70_PERCENT', tag: 'pub' });
    if (!pub.ok) console.error(`${pub.code === 4 ? 'FAIL' : 'ABORT'}: ${pub.reason}`);
    else console.log(`[pub] OK 出版リクエスト送信（審査へ・通常72h） URL=${pub.url}`);
    await ctx.close();
    process.exit(pub.ok ? 0 : pub.code);
  }

  // ═══════════════ 新規提出フロー（既定 / --commit-publish で出版）═══════════════
  // ── 再開: draftAsin があれば既存ドラフトへ、無ければ新規作成 ──
  const existingDraft = getDraftAsin(ID);
  // 新規作成の詳細フォームも再認証（/ap/signin・max_auth_age=0）を挟む。以前は page.goto だけで、
  // サインイン画面のまま #data-title を 30 秒待ってタイムアウトしていた（2026-10-02 j-02・DN-0262）。
  let reached;
  if (existingDraft) {
    console.log(`[2] 既存ドラフト ${existingDraft} を再開（重複作成しない）`);
    reached = await gotoTitleSetup(page, `https://kdp.amazon.co.jp/ja_JP/title-setup/kindle/${existingDraft}/details`);
  } else {
    console.log('[2] 新規 Kindle 本 詳細フォームへ…');
    reached = await gotoTitleSetup(page, 'https://kdp.amazon.co.jp/action/mangaactions.createkindle/ja_JP/title-setup/kindle/new/details');
  }
  if (!reached) {
    console.error('ABORT: KDP がパスワードの再入力を求めたまま（3 分以内に入力されなかった）。KDP の永続プロファイルでサインインし直してから再実行する（本は作成されていない）');
    await ctx.close();
    process.exit(3);
  }
  await page.waitForSelector('#data-title', { timeout: 30000 });
  await sleep(1500);

  // ── ページ1: 詳細記入 ──
  const fillId = async (id, val) => {
    if (val == null || val === '') return;
    try { const loc = page.locator('#' + id + ':not([type=hidden])'); if (await loc.count() === 0) { console.log(`[fill] SKIP #${id}`); return; } await loc.first().fill(String(val)); }
    catch (e) { console.log(`[fill] WARN #${id}: ${e.message.split('\n')[0]}`); }
  };
  try { await page.selectOption('#data-language-native', { label: '日本語' }); } catch {}
  await fillId('data-title', book.title);
  await fillId('data-title-pronunciation', book.titleKana);
  await fillId('data-title-romanized', book.titleRomaji);
  await fillId('data-subtitle', book.subtitle);
  await fillId('data-subtitle-pronunciation', book.subKana);
  await fillId('data-subtitle-romanized', book.subRomaji);
  await fillId('data-publisher-label', book.label);
  await fillId('data-publisher-label-pronunciation', book.labelKana);
  await fillId('data-publisher-label-romanized', book.labelRomaji);
  await fillId('data-series-title', book.series);
  await fillId('data-series-title-pronunciation', book.seriesKana);
  await fillId('data-series-title-romanized', book.seriesRomaji);
  await fillId('data-series-number', book.volume);
  await fillId('data-print-book-primary-author-last-name-jp', book.author);
  await fillId('data-primary-author-pronunciation', book.authorKana);
  await fillId('data-primary-author-name-romanized', book.authorRomaji);
  try {
    const descHtml = descriptionToHtml(book.description);
    const ok = await page.evaluate((h) => { try { const k = Object.keys(window.CKEDITOR?.instances || {})[0]; if (k) { window.CKEDITOR.instances[k].setData(h); return true; } } catch {} return false; }, descHtml);
    console.log('[fill] 説明文 CKEditor ' + (ok ? 'OK' : 'WARN(手入力要)'));
  } catch (e) { console.log('[fill] 説明文 WARN: ' + e.message.split('\n')[0]); }
  try { await page.check('#non-public-domain', { force: true }); } catch (e) { console.log('[fill] WARN 権利: ' + e.message.split('\n')[0]); }
  try { await page.check('input[name="data[is_adult_content]-radio"][value="false"]', { force: true }); } catch (e) { console.log('[fill] WARN 成人向け: ' + e.message.split('\n')[0]); }
  for (let i = 0; i < Math.min(7, book.keywords.length); i++) await fillId('data-keywords-' + i, book.keywords[i]);
  console.log('[fill] 詳細記入完了');

  // ── カテゴリー（ドロップダウン階層 + 末端「場所」チェックボックス）──
  const selectCategory = async () => {
    // 既存ドラフト再開時: 既にカテゴリー設定済みなら modal を再操作しない（再操作は解除/ハングの原因）
    try {
      const already = await page.evaluate(() => (document.body.innerText.match(/(\d+)\s*個のカテゴリーを選択済み/) || [])[1] || '0');
      if (already && already !== '0') { console.log(`[cat] 既に ${already} 個選択済み → スキップ`); return true; }
    } catch {}
    // 保存済みドラフトの再開では上の modal 内カウンタが無く、代わりに「本の現在のカテゴリー … › <末端>」
    // が出る。両方見ないと resume が毎回「L0 選択失敗（候補なし）」で誤 ABORT する（2026-08-03 f-08 実測）。
    try {
      const saved = await page.evaluate(() => ((document.body.innerText || '').match(/本の現在のカテゴリー\s*\n?\s*([^\n]+)/) || [])[1] || '');
      if (saved) {
        if (saved.includes(book.catLeaf)) { console.log(`[cat] 設定済み「${saved.trim()}」→ スキップ`); return true; }
        console.log(`[cat] 設定済みだが末端 "${book.catLeaf}" と不一致: ${saved.trim()}`);
        return false;
      }
    } catch {}
    for (const sel of ['button:has-text("カテゴリーを選択")', 'text=カテゴリーを選択']) { try { const l = page.locator(sel); if (await l.count()) { await l.first().click({ timeout: 8000 }); break; } } catch {} }
    await sleep(2500);
    for (let lvl = 0; lvl < book.catDropdowns.length; lvl++) {
      const label = book.catDropdowns[lvl];
      const sel = page.locator('select[name^="react-aui-"]').nth(lvl);
      try { await sel.waitFor({ state: 'attached', timeout: 10000 }); } catch {}
      let opts = [];
      for (let t = 0; t < 30; t++) { try { opts = await sel.evaluate((s) => Array.from(s.options).map((o) => o.text)); } catch { opts = []; } if (opts.includes(label)) break; await sleep(500); }
      if (!opts.includes(label)) { console.log(`[cat] L${lvl} "${label}" 選択失敗。候補: ${opts.slice(0, 30).join(' / ')}`); return false; }
      try { await sel.selectOption({ label }); await sleep(2000); } catch (e) { console.log(`[cat] L${lvl} selectOption失敗`); return false; }
    }
    try { const box = page.getByText(book.catLeaf, { exact: true }); await box.first().waitFor({ state: 'visible', timeout: 8000 }); await box.first().click(); await sleep(1500); }
    catch (e) { console.log(`[cat] 場所チェック失敗 "${book.catLeaf}": ${e.message.split('\n')[0]}`); return false; }
    let cnt = '?'; try { cnt = await page.evaluate(() => (document.body.innerText.match(/(\d+)\s*個のカテゴリーを選択済み/) || [])[1] || '?'); } catch {}
    if (cnt === '0' || cnt === '?') { console.log('[cat] WARN 掲載場所0 → 保存中止'); return false; }
    for (const sel of ['button:has-text("カテゴリーを保存")', 'text=カテゴリーを保存']) { try { const l = page.locator(sel); if (await l.count()) { await l.first().click({ timeout: 8000 }); break; } } catch {} }
    await sleep(3000);
    return true;
  };
  const catOk = await selectCategory();
  console.log(`[cat] ${catOk ? `OK (${book.catDropdowns.join('>')}>[${book.catLeaf}])` : '要確認'}`);
  if (!catOk) { await shot(page, '02-category-fail'); console.error('ABORT: カテゴリー登録失敗（--diag-category で末端ラベル確認）'); await ctx.close(); process.exit(3); }
  await shot(page, '02-details');

  // ── 保存して続行 → ページ2(コンテンツ)。ここで初めて ASIN が発番されるので永続化 ──
  for (const sel of ['#save-and-continue', '#save-and-continue-announce', 'button:has-text("保存して続行")']) { try { const l = page.locator(sel); if (await l.count()) { await l.first().click({ timeout: 8000 }); break; } } catch {} }
  await page.waitForURL(/title-setup\/kindle\/[^/]*\/content/i, { timeout: 30000 }).catch(() => {});
  const asin = (page.url().match(/kindle\/([A-Z0-9]{10,})\//) || [])[1] || existingDraft || '(unknown)';
  if (asin !== '(unknown)') setDraftAsin(ID, asin);
  if (!/\/content/i.test(page.url())) {
    let errs = []; try { errs = await page.evaluate(() => Array.from(document.querySelectorAll('.a-alert-content, [class*="error"]')).map((e) => (e.textContent || '').trim()).filter((t) => t && t.length < 120).slice(0, 8)); } catch {}
    console.error('ABORT: ページ2へ遷移できず。URL=' + page.url() + '\n  エラー: ' + errs.join(' / '));
    await shot(page, '03-content-fail'); await ctx.close(); process.exit(3);
  }
  console.log(`[3] コンテンツページ到達（draft ${asin}）`);

  // ── 原稿EPUB + 表紙 + DRM アップロード → 原稿処理「完了」まで待機 ──
  await page.waitForSelector('#data-assets-interior-file-upload-AjaxInput', { state: 'attached', timeout: 30000 });
  await sleep(1500);
  try { await page.check('input[name="data[is_drm]-radio"][value="true"]', { force: true }); console.log('[3] DRM=有効'); } catch {}
  console.log('[3] 原稿(EPUB) アップロード…');
  await page.locator('#data-assets-interior-file-upload-AjaxInput').setInputFiles(book.epub);
  console.log('[3] 表紙 アップロード…');
  await page.locator('#data-assets-cover-file-upload-AjaxInput').setInputFiles(book.cover);
  // 判定は原稿固有の文言のみ（表紙の「正常にアップロード」で早期完了と誤認しない）。最大10分。
  let up = 'timeout';
  for (let t = 0; t < 120; t++) {
    await sleep(5000);
    const txt = await page.evaluate(() => document.body.innerText || '').catch(() => '');
    if (/ファイルの処理中に問題|処理中にエラー/.test(txt)) { up = 'error'; break; }
    if (/原稿チェックが完了しました|ファイルの処理が完了しました/.test(txt)) { up = 'ok'; break; }
    if (t % 6 === 0) console.log(`[3] 原稿処理待ち… ${t * 5}s`);
  }
  await shot(page, '04-uploaded');
  console.log('[3] 原稿処理: ' + up);
  if (up === 'error') { console.error('ABORT: 原稿がKDP変換で失敗（.svg拡張子のJPEG等を疑う→build確認）'); await ctx.close(); process.exit(4); }
  if (up === 'timeout') { console.error('ABORT: 原稿処理が10分で完了せず（スクショ確認）'); await ctx.close(); process.exit(4); }

  // ── 表紙は投げっぱなしにせず「正常にアップロード」を実査する ──
  // 原稿と同時に投げると表紙側の AJAX だけ無言で落ちることがある（2026-08-03 f-08 で実測。原稿は
  // 完了・表紙は「表紙がアップロードされていません」のままで、価格ページへ進めず ABORT した）。
  // 判定文言は「正常にアップロード」（＝原稿側）ではなく「表紙のアップロードに成功しました」。
  // ただしこの文字列は全パターンが非表示テンプレとして DOM に常駐するので innerText(可視) で見る。
  // 併せてサムネイル <img> の実在も見て、未アップロード時の placeholder と区別する。
  // 判定は必ず「成功の肯定証拠 → 無ければ否定」の順。未アップロード時の placeholder
  // 「表紙がアップロードされていません」は成功後も innerText に残るため、否定を先に見ると
  // 永久に false になる（2026-08-03 に f-09 でこの順序ミスにより偽の ABORT を出した）。
  const coverUploaded = async () => page.evaluate(() => {
    const txt = document.body.innerText || '';
    if (/表紙のアップロードに成功しました/.test(txt)) return true;
    const input = document.querySelector('#data-assets-cover-file-upload-AjaxInput');
    const sec = input && input.closest('div[class*="a-row"], section, form');
    if (sec && Array.from(sec.querySelectorAll('img')).some((i) => i.naturalWidth > 40)) return true;
    return false;
  });
  let coverOk = await coverUploaded();
  for (let attempt = 1; attempt <= 3 && !coverOk; attempt++) {
    if (attempt > 1) {
      console.log(`[3] 表紙 再アップロード（${attempt}回目）…`);
      await page.locator('#data-assets-cover-file-upload-AjaxInput').setInputFiles(book.cover);
    }
    for (let t = 0; t < 18 && !coverOk; t++) { await sleep(5000); coverOk = await coverUploaded(); }
  }
  console.log('[3] 表紙: ' + (coverOk ? 'ok' : 'fail'));
  if (!coverOk) { await shot(page, '04b-cover-fail'); console.error('ABORT: 表紙がアップロードされないまま（3回試行）。スクショで表紙欄を確認'); await ctx.close(); process.exit(4); }

  // ── AI 生成コンテンツ申告（config の aiDeclaration に準拠・fillAiDeclaration を共用）──
  try { await fillAiDeclaration(page, book.aiDeclaration); } catch (e) { console.log('[4] AI申告 WARN: ' + e.message.split('\n')[0]); }
  await sleep(1000);

  // ── アクセシビリティ（画像alt questionnaire・React制御ラジオ）──
  // value= unknown|not_readable|partially_readable|readable。既定 "unknown"（含まれているか不明）
  // = alt未検証の正直な回答（KDPも既定で選択済み）。page.check は React state 確認で timeout するため
  // 実行時DOM上で input.click()（React onChange 発火）する。
  try {
    const val = book.accessibility || 'unknown';
    const set = await page.evaluate((v) => {
      const r = document.querySelector(`input[name="data[accessibility][image_reading]"][value="${v}"]`);
      if (!r) return 'missing';
      if (!r.checked) { r.click(); return 'set'; }
      return 'already';
    }, val);
    console.log(`[4] アクセシビリティ=${val} (${set})`);
  } catch (e) { console.log('[4] アクセシビリティ WARN: ' + e.message.split('\n')[0]); }
  await sleep(400);
  // 新規アップロード時の affirmation（「回答が正しいことを確認」）＝React動的描画。
  // input[type=checkbox] / [role=checkbox] 両対応で文脈テキスト一致のものを click。
  try {
    const affirmed = (await affirmUploadAnswers(page)).found > 0;
    if (!affirmed) {
      const lbl = page.getByText('自分の回答が正しいことを確認することになります', { exact: false });
      if (await lbl.count()) await lbl.first().click({ timeout: 4000 }).catch(() => {});
    }
    console.log(`[4] affirmation: ${affirmed ? 'checked' : 'fallback-label-click'}`);
  } catch (e) { console.log('[4] affirmation WARN: ' + e.message.split('\n')[0]); }
  await sleep(1000);
  await shot(page, '05-content-final');

  // ── 保存して続行 → ページ3(価格) ──
  for (const sel of ['#save-and-continue', '#save-and-continue-announce', 'button:has-text("保存して続行")']) { try { const l = page.locator(sel); if (await l.count()) { await l.first().click({ timeout: 8000 }); break; } } catch {} }
  await page.waitForURL(/title-setup\/kindle\/[^/]*\/pricing/i, { timeout: 30000 }).catch(() => {});
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  await sleep(4000);
  if (!/\/pricing/i.test(page.url())) {
    let errs = []; try { errs = await page.evaluate(() => Array.from(document.querySelectorAll('.a-alert-content, [class*="error"]')).map((e) => (e.textContent || '').trim()).filter((t) => t && t.length < 120).slice(0, 8)); } catch {}
    console.error('ABORT: 価格ページへ遷移できず。エラー: ' + errs.join(' / ')); await shot(page, '06-pricing-fail'); await ctx.close(); process.exit(3);
  }
  console.log('[5] 価格ページ到達');

  // ── ページ3: 価格設定（KDPセレクト / 全地域 / 70% / ¥price）──
  if (book.kdpSelect) { try { const s = page.locator('input[name="data[is_select]-check"]'); if (!(await s.isChecked().catch(() => true))) await s.check({ force: true }); console.log('[5] KDPセレクト=加入'); } catch (e) { console.log('[5] KDPセレクト WARN'); } }
  try { const all = page.getByText('すべての地域', { exact: false }); if (await all.count()) { await all.first().scrollIntoViewIfNeeded(); await all.first().click(); await sleep(1000); } } catch {}
  try { await page.check('input[name="data[digital][royalty_rate]-radio"][value="70_PERCENT"]', { force: true }); console.log('[5] ロイヤリティ=70%'); } catch (e) { console.log('[5] ロイヤリティ WARN'); }
  await sleep(1000);
  try { const p = page.locator('input[name="data[digital][channels][amazon][JP][price_vat_inclusive]"]'); await p.scrollIntoViewIfNeeded(); await p.fill(String(book.price)); await p.press('Tab'); console.log(`[5] JP価格=¥${book.price}`); } catch (e) { console.log('[5] 価格 WARN'); }
  await sleep(3000);
  await shot(page, '07-pricing');
  // 出版前検証（価格/ロイヤリティ不一致なら出版しない）
  try {
    const st = await page.evaluate(() => ({ roy: (document.querySelector('input[name="data[digital][royalty_rate]-radio"]:checked') || {}).value || '', price: (document.querySelector('input[name="data[digital][channels][amazon][JP][price_vat_inclusive]"]') || {}).value || '' }));
    console.log(`[5] 出版前検証: ロイヤリティ=${st.roy} / JP価格=${st.price}`);
    if (st.roy !== '70_PERCENT' || String(st.price) !== String(book.price)) { console.error('ABORT: 価格/ロイヤリティ不一致 → 出版せず停止'); await ctx.close(); process.exit(3); }
  } catch {}

  // ── 出版（不可逆）: --commit-publish のときのみ ──
  if (!COMMIT_PUBLISH) {
    for (const sel of ['#save', '#save-announce']) { try { const l = page.locator(sel); if (await l.count()) { await l.first().click({ timeout: 8000 }); break; } } catch {} }
    await sleep(4000); await shot(page, '08-saved');
    printChecklist(asin, up);
    writeCatalogUploaded(ID, { epub: book.epub, cover: book.cover }, 'new-draft');
    console.log('[done] DRAFT 完了（詳細+カテゴリー+原稿処理完了+AI申告+アクセシビリティ+価格・下書き保存）。出版は --commit-publish で再実行。');
    await ctx.close();
    process.exit(0);
  }
  console.log('[6] ★出版: 「Kindle本を出版」クリック…');
  let pub = false;
  for (const sel of ['#save-and-publish', 'button:has-text("Kindle 本を出版")', 'button:has-text("Kindle本を出版")']) { try { const l = page.locator(sel); if (await l.count()) { await l.first().scrollIntoViewIfNeeded(); await l.first().click({ timeout: 8000 }); pub = true; break; } } catch {} }
  const outcome = pub ? await readPublishOutcome(page) : { ok: false, errors: ['出版ボタンが見つからない'], url: page.url() };
  await shot(page, '09-published');
  console.log('[6] 出版後: ' + (outcome.ok ? 'リクエスト送信確認（審査へ・通常72h）' : `FAIL 出版されていない${outcome.errors.length ? '（' + outcome.errors.join(' / ') + '）' : ''}`) + ' URL=' + outcome.url);
  if (outcome.ok) writeCatalogUploaded(ID, { epub: book.epub, cover: book.cover }, 'publish');
  await ctx.close();
  process.exit(outcome.ok ? 0 : 2);
} catch (e) {
  console.error('FATAL: ' + (e.stack || e.message));
  try { await ctx.close(); } catch {}
  process.exit(1);
}

// ── チェックリスト出力（下書き完了時）──
function printChecklist(asin, up) {
  const cl = [
    '', '========================================================',
    ` KDP 提出前チェックリスト  ${ID}  ${book.title}`,
    '========================================================',
    ` ドラフト: https://kdp.amazon.co.jp/ja_JP/title-setup/kindle/${asin}/pricing`,
    ` draft ASIN: ${asin}`, '',
    ' 自動完了:',
    '   [x] 詳細/フリガナ/ローマ字/サブ/レーベル/シリーズ/著者/説明文/キーワード',
    '   [x] 権利=著作権者本人 / 成人向け=いいえ',
    `   [x] カテゴリー: ${book.catDropdowns.join(' > ')} > [${book.catLeaf}]`,
    `   [x] 原稿(EPUB)+表紙+DRM / 原稿処理=${up}`,
    `   [x] AI申告(img=${book.aiDeclaration.images}) / アクセシビリティ=${book.accessibility}`,
    `   [x] KDPセレクト=${book.kdpSelect} / 70% / ¥${book.price}`, '',
    ' ★人が確認して出版（不可逆）:',
    `   [ ] 管理画面で目次を確認し、KDP のオンラインプレビューアで端末表示を目視（${book.previewNote || '選択肢連番・章構成'}）`,
    '   [ ] 内容・価格を最終確認 →「Kindle本を出版」（または --commit-publish で再実行）',
    '   [ ] 公開後: ASIN を catalog/08戦略doc/README の3箇所に記録',
    '========================================================', '',
  ].join('\n');
  console.log(cl);
  try { writeFileSync(join(TMP, `${K(ID)}-checklist.txt`), cl); } catch {}
}
