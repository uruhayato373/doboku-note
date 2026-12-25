#!/usr/bin/env node
/**
 * coconala-edit.mjs — 既存ココナラ サービスの内容を SoT から修正する Playwright エディタ
 * ---------------------------------------------------------------------------
 * カタログ（coconala-services.ts）＋ listings（coconala-listings.json）を真実源に、
 * 既存サービスの編集ページ（/mypage/services/{id}）を開いてフィールドを再充填する。
 * 価格改定・文面修正・カテゴリ変更を「SoT を直してこのスクリプトを回す」運用にする。
 *
 * 安全弁: 既定は「下書きで保存」。反映（再公開）は --commit。account assert。
 * 公開中サービスの編集画面には「下書きで保存」が無いので、--commit なしは送信しない dry-run になる
 * （アカウント・画面到達・画像スロット枚数・フィールド入力・更新ボタンの存在まで確かめて exit 0）。
 * 画像のアップロード・削除は送信前でもその場で公開側へ反映されるため、dry-run では画像に触らない。
 *
 * 使い方:
 *   node scripts/coconala/coconala-edit.mjs --service coconala-tensaku-set --commit      # カタログの現値を反映
 *   node scripts/coconala/coconala-edit.mjs --service coconala-shindan --fields price     # 価格だけ更新（下書き保存）
 *   node scripts/coconala/coconala-edit.mjs --service-id 4317349 --service coconala-shindan  # 下書きを直接編集（テスト用）
 *
 * --fields で更新対象を限定（カンマ区切り: title,catchphrase,category,body,purchaseNote,price,delivery）。
 * 省略時は全フィールドを SoT で上書き（フル同期）。
 * ---------------------------------------------------------------------------
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  ROOT, launchContext, waitForLogin, assertAccount, sleep, readCatalog, readListings, writeBackCatalog, resolveImagePath,
} from '../lib/coconala-session.mjs';
import { fillServiceForm, submitForm, uploadImage, replaceImage, readImageKeys, listSubmitButtons, readServiceForm, readEmptyRequiredGroups } from '../lib/coconala-form.mjs';
import { judgeImageReplace, judgeReadBack } from '../lib/coconala-read-back.mjs';
import { judgeFillResult } from '../lib/coconala-fill-judge.mjs';

const argv = process.argv.slice(2);
const getArg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const COMMIT = argv.includes('--commit');
const SERVICE = getArg('--service');
const SERVICE_ID = getArg('--service-id'); // 数値 id を直接指定（下書きの直接編集）
const ONLY = (getArg('--fields') || '').split(',').map((s) => s.trim()).filter(Boolean);
// --image <path>: 商品画像をアップロード。既定は「画像だけ追加して更新」（本文フィールドは触らない）。
// listings に画像パスが無いので明示指定。省略時は content/coconala/assets/thumb-<key>.png を既定候補に。
const IMAGE = getArg('--image');
const FORCE_IMAGE = argv.includes('--force-image');
// --replace-image: 既存スロットを全削除してから --image を1枚入れる（デザイン刷新用・2026-08-05）。
//   uploadImage は追加専用なので、差し替えたいときはこちらを使う。
const REPLACE_IMAGE = argv.includes('--replace-image');
// bare 名は assets 既定へ解決＋事前存在確認（publish と同じ・orphan/中断防止）。
const imgResolved = resolveImagePath(IMAGE);
if (!imgResolved.ok) { console.error(`ABORT: ${imgResolved.reason}（--image は bare 名なら content/coconala/assets/ に解決）`); process.exit(1); }
const IMAGE_ABS = imgResolved.abs;
const IMAGE_ONLY = !!IMAGE && ONLY.length === 0; // --image かつ --fields 指定なし → 画像のみ更新
if (!SERVICE) { console.error('--service <id> required（listings/カタログの id）'); process.exit(1); }

const catalog = readCatalog();
const listings = readListings();
const svc = catalog[SERVICE];
const lst = listings[SERVICE];
if (!svc) { console.error(`ABORT: カタログに "${SERVICE}" が無い`); process.exit(1); }
if (!lst) { console.error(`ABORT: listings に "${SERVICE}" が無い`); process.exit(1); }

// 編集対象の数値 id を解決: --service-id 優先 → カタログ serviceUrl から
let numericId = SERVICE_ID;
if (!numericId) numericId = (svc.serviceUrl.match(/\/services\/(\d+)/) || [])[1];
if (!numericId) { console.error(`ABORT: 編集対象の数値 id を解決できない（listed で serviceUrl があるか、--service-id を指定）`); process.exit(1); }

// フルフィールド → --fields で絞り込み
const allFields = {
  title: svc.title,
  catchphrase: lst.catchphrase,
  category: lst.category,
  genreFacets: lst.genreFacets || [],
  provisionFormat: lst.provisionFormat || '1',
  body: lst.body,
  purchaseNote: lst.purchaseNote,
  priceYen: svc.priceYen,
  deliveryDays: lst.deliveryDays,
  orderLimit: svc.weeklyCapacity,
  faq: lst.faq,
  options: lst.options,
  subscribable: lst.subscribable,
  checkboxGroups: lst.checkboxGroups,
};
const keyMap = { title: 'title', catchphrase: 'catchphrase', category: 'category', body: 'body', purchaseNote: 'purchaseNote', price: 'priceYen', delivery: 'deliveryDays' };
let fields = allFields;
if (ONLY.length) {
  fields = {};
  for (const k of ONLY) { const fk = keyMap[k] || k; if (fk in allFields) fields[fk] = allFields[fk]; }
  // category を触るなら provisionFormat も保持不要（部分更新）
}
console.log(`[prep] edit service=${SERVICE} id=${numericId} fields=${ONLY.length ? ONLY.join(',') : IMAGE_ONLY ? 'IMAGE_ONLY(画像のみ)' : 'ALL'} mode=${COMMIT ? 'COMMIT(反映)' : svc.status === 'draft' ? 'DRAFT(下書き)' : 'DRY-RUN(公開済み・送信しない)'}`);

mkdirSync(join(ROOT, '.tmp/coconala'), { recursive: true });
const shot = (n) => join(ROOT, '.tmp/coconala', n);

const ctx = await launchContext({ headless: false });
try {
  const page = ctx.pages()[0] || (await ctx.newPage());
  const lg = await waitForLogin(page, { tag: '[edit]' });
  if (!lg.ok) { console.error('ABORT:', lg.reason); await ctx.close(); process.exit(2); }
  const acc = await assertAccount(page, { tag: '[edit]' });
  if (!acc.ok) { console.error('ABORT:', acc.reason); await ctx.close(); process.exit(2); }

  await page.goto(`https://coconala.com/mypage/services/${numericId}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  try { await page.waitForLoadState('networkidle', { timeout: 15000 }); } catch {}
  await sleep(3000);
  if (!/\/mypage\/services\/\d+/.test(page.url())) { console.error('ABORT: 編集ページに到達できない（id 不正 or 権限）'); await ctx.close(); process.exit(3); }

  // 公開中サービスの編集画面（「下書きで保存」が無い）で --commit が無ければ dry-run。
  // 画像のアップロード・削除は送信前でもその場でサーバへ反映されるので、dry-run では画像に触らず読むだけにする。
  const LIVE_DRY_RUN = !COMMIT && !(await listSubmitButtons(page)).includes('下書きで保存');
  if (LIVE_DRY_RUN) console.log('[edit] dry-run: 公開中サービスの編集画面。画像は触らず、入力と更新ボタンの存在だけ確かめる（反映は --commit）');

  let beforeFirstImage = null;
  // 画像アップロード（--image）。IMAGE_ONLY なら本文フィールドは触らない（画像だけ更新）。
  if (IMAGE_ABS && LIVE_DRY_RUN) {
    const slots = await readImageKeys(page); // 今の画面（media-tile）と旧画面の両方を数える
    console.log(`[edit] dry-run 画像: 現在 ${slots.length} 枚 → ${REPLACE_IMAGE ? '差し替え' : '追加'}予定 ${IMAGE_ABS}（未実行）`);
  } else if (IMAGE_ABS) {
    if (REPLACE_IMAGE) beforeFirstImage = (await readImageKeys(page))[0] || null;
    const ir = REPLACE_IMAGE
      ? await replaceImage(page, IMAGE_ABS, { tag: '[edit]' })
      : await uploadImage(page, IMAGE_ABS, { tag: '[edit]', force: FORCE_IMAGE });
    console.log(`[edit] 画像${REPLACE_IMAGE ? '差し替え' : ''}:`, JSON.stringify(ir));
    if (!ir.ok) { console.error('[edit] ★画像アップロード失敗→中断（保存しない）'); await page.screenshot({ path: shot(`edit-image-fail-${SERVICE}.png`) }).catch(() => {}); await ctx.close(); process.exit(3); }
    if (!REPLACE_IMAGE && !ir.added && !FORCE_IMAGE) { console.log('[edit] 画像は既存のため追加せず終了（--force-image で追加可）'); await ctx.close(); process.exit(0); }
  }

  if (!IMAGE_ONLY) {
    const { log, warnings } = await fillServiceForm(page, fields, { tag: '[edit]' });
    log.forEach((l) => console.log('   ', l));
    const required = await readEmptyRequiredGroups(page);
    console.log(`[edit] 必須の選択欄: ${required.checked.length} 欄を確認（${required.checked.join('・')}）・未選択 ${required.empty.length} 欄`);
    if (required.checked.length === 0) warnings.push('必須の選択欄を 1 つも読めない（画面の作りが変わった疑い）');
    for (const name of required.empty) warnings.push(`必須の選択欄「${name}」が未選択（このままでは保存が弾かれる。値は listings の checkboxGroups に書く）`);
    if (warnings.length) { console.log('[edit] ⚠ warnings:'); warnings.forEach((w) => console.log('    -', w)); }
    // 欄が見つからないのに dry-run が ok を返していた（DN-0894）。欄の名前を出して、dry-run でも --commit でも止める
    const verdict = judgeFillResult({ log, warnings, commit: COMMIT });
    if (!verdict.ok) {
      console.error(`[edit] ★${COMMIT ? '入力警告' : '欄が見つからない'}ため${COMMIT ? '更新を' : '成功とは言えない・'}中止（${verdict.blocking.length} 件）:`);
      for (const b of verdict.blocking) console.error(`    - ${b}`);
      await page.screenshot({ path: shot(`edit-field-missing-${SERVICE}.png`) }).catch(() => {});
      await ctx.close();
      process.exit(4);
    }
  }
  await page.screenshot({ path: shot(`edit-filled-${SERVICE}.png`) }).catch(() => {});

  const r = await submitForm(page, { commit: COMMIT, dryRun: LIVE_DRY_RUN, tag: '[edit]' });
  console.log(`[edit] ${r.action}:`, JSON.stringify({ ok: r.ok, url: r.url, errors: r.errors, reason: r.reason }));
  await page.screenshot({ path: shot(`edit-result-${SERVICE}.png`) }).catch(() => {});
  // 公開成功 & カタログがまだ draft → listed へ書き戻し（下書きを公開した場合）
  if (COMMIT && r.ok && svc.status === 'draft') {
    const publicUrl = `https://coconala.com/services/${numericId}`;
    if (writeBackCatalog(SERVICE, publicUrl)) console.log(`[edit] カタログ書き戻し: ${SERVICE} → listed / ${publicUrl}`);
    console.log('    ★ account.json は既設定。/links には listed で表示されます');
  }
  // 保存後に編集画面を開き直し、入れた文字が残っているかを確かめる（送信の成功だけでは更新できたと言えない・DN-1315）
  let readBack = null;
  if (COMMIT && r.ok && !IMAGE_ONLY) {
    await sleep(3000);
    await page.goto(`https://coconala.com/mypage/services/${numericId}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    try { await page.waitForLoadState('networkidle', { timeout: 15000 }); } catch {}
    await sleep(3000);
    const back = judgeReadBack({ url: page.url(), numericId, fields, read: await readServiceForm(page).catch(() => null) });
    readBack = back.ok ? 'ok' : 'mismatch';
    if (!back.ok) {
      console.error(`[edit] ★保存後の読み直しが合わない（送信は成功と出たが、反映を確かめられない）: ${back.reason}`);
      for (const d of back.diffs) console.error(`    - ${d.field}: 正本「${d.want}」／画面「${d.got}」`);
      r.ok = false;
    } else console.log(`[edit] 保存後に読み直し: ${back.compared.length} 欄（${back.compared.join('・')}）が正本どおり${back.unchecked.length ? `。照合していない欄: ${back.unchecked.join('・')}（画面で確かめる）` : ''}`);
  }
  // 画像の差し替えは、保存後に読み直して 1 枚だけ・先頭が新しいことを確かめる（ok:true だけでは古い画像が残っていた・DN-1142）
  let imageCheck = null;
  if (COMMIT && r.ok && IMAGE_ABS && REPLACE_IMAGE) {
    await sleep(3000);
    await page.goto(`https://coconala.com/mypage/services/${numericId}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    try { await page.waitForLoadState('networkidle', { timeout: 15000 }); } catch {}
    await sleep(3000);
    const onTarget = new RegExp(`/mypage/services/${numericId}(?:[/?#]|$)`).test(page.url());
    const j = onTarget ? judgeImageReplace({ beforeFirst: beforeFirstImage, after: await readImageKeys(page) }) : { ok: false, reason: '対象の出品の編集画面を開き直せない' };
    imageCheck = j.ok ? 'ok' : 'mismatch';
    if (j.ok) console.log('[edit] 保存後に画像を読み直し: 1 枚だけ・先頭は新しい画像');
    else { console.error(`[edit] ★画像の差し替えが反映されていない: ${j.reason}`); r.ok = false; }
  }
  if (!r.ok) process.exitCode = 2;
  console.log('RESULT:', JSON.stringify({ service: SERVICE, id: numericId, mode: COMMIT ? 'commit' : r.dryRun ? 'dry-run' : 'draft', ok: r.ok, readBack, imageCheck }));
} finally {
  await ctx.close();
}
