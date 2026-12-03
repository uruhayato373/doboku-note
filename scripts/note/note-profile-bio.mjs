#!/usr/bin/env node
// note の自己紹介（プロフィール欄）を content/note/プロフィール.md の「採用版」に合わせるブラウザ CLI。既定は差分の表示のみ、反映は --commit。
// 罠: note ID が dobokunote でなければ中断する。保存後は設定画面の読み戻しと公開 API の profile の両方で一致を確かめる。Playwright の note プロファイルにログイン済みが前提。
/**
 * note-profile-bio.mjs
 * ---------------------------------------------------------------------------
 * 正本: content/note/プロフィール.md の最初の「## 採用版」見出しの直後のコードブロック。
 * 実機仕様（2026-12-03）: 編集画面は `/settings/profile`。自己紹介は `textarea[name="editBiography"]`、
 * 送信は「保存」。同じ画面の他の欄（名前・アイコンなど）は触らない。
 *
 * 使い方:
 *   npm run note-profile-bio              # 正本・設定画面・公開 API の 3 つを並べて表示（書込なし）
 *   npm run note-profile-bio -- --commit  # 正本の採用版を保存し、読み戻して確かめる
 * ---------------------------------------------------------------------------
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NOTE_CREATOR as CREATOR } from '../lib/site-identity.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { launchNoteContext } from '../lib/note-browser.mjs';
import { sleep } from '../lib/sleep.mjs';

const LIMIT = 140;
const TMP = join(ROOT, '.tmp');
const COMMIT = process.argv.includes('--commit');
mkdirSync(TMP, { recursive: true });

/** プロフィール.md の最初の「## 採用版」直後のコードブロックを返す。 */
function adoptedBio(markdown) {
  const text = markdown.replace(/\r\n/g, '\n');
  const m = text.match(/^## 採用版[^\n]*\n[\s\S]*?^```[^\n]*\n([\s\S]*?)\n```/m);
  return m ? m[1].trim() : null;
}

const publicBio = () => {
  const r = spawnSync('curl', ['-sS', '-m', '30', '--ssl-no-revoke', '-H', 'User-Agent: Mozilla/5.0',
    `https://note.com/api/v2/creators/${CREATOR}`], { encoding: 'utf-8', maxBuffer: 8 * 1024 * 1024 });
  try { return JSON.parse(r.stdout)?.data?.profile ?? null; } catch { return null; }
};

const BIO = adoptedBio(readFileSync(join(ROOT, 'content/note/プロフィール.md'), 'utf8'));
if (!BIO) { console.error('ABORT: プロフィール.md に「## 採用版」のコードブロックが無い'); process.exit(1); }
if ([...BIO].length > LIMIT) { console.error(`ABORT: 採用版が ${[...BIO].length} 字で ${LIMIT} 字を超える`); process.exit(1); }
console.log(`[0] 正本の採用版（${[...BIO].length} 字）: ${BIO}`);

const ctx = await launchNoteContext();
try {
  const page = ctx.pages()[0] || (await ctx.newPage());
  await page.goto('https://note.com/settings/account', { waitUntil: 'domcontentloaded', timeout: 60000 });
  try { await page.waitForLoadState('networkidle', { timeout: 20000 }); } catch {}
  await sleep(3000);
  const acct = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '));
  if (!acct.includes(CREATOR)) { console.error(`ABORT: note ID が ${CREATOR} でない（未ログインを含む）`); process.exitCode = 2; }
  else {
    console.log(`[1] account gate OK (note ID=${CREATOR})`);
    await page.goto('https://note.com/settings/profile', { waitUntil: 'domcontentloaded', timeout: 60000 });
    try { await page.waitForLoadState('networkidle', { timeout: 20000 }); } catch {}
    await sleep(3000);
    const box = page.locator('textarea[name="editBiography"]');
    if ((await box.count()) !== 1) { console.error('ABORT: 自己紹介の入力欄が 1 つに決まらない'); process.exitCode = 3; }
    else {
      const before = await box.inputValue();
      console.log(`[2] 設定画面の現在値（${[...before].length} 字）: ${before}`);
      console.log(`[2] 公開 API の現在値: ${publicBio()}`);
      if (!COMMIT) console.log('\n[dry-run] 書込なしで終了。反映は --commit。');
      else if (before === BIO) console.log('[3] 既に採用版と同じ → 何もしない');
      else {
        await box.fill(BIO); await sleep(600);
        if ((await box.inputValue()) !== BIO) { console.error('ABORT: 入力の読み戻しが一致しない'); process.exitCode = 4; }
        else {
          const save = page.getByRole('button', { name: '保存', exact: true });
          if ((await save.count()) !== 1 || (await save.isDisabled().catch(() => true))) { console.error('ABORT: 「保存」ボタンが 1 つに決まらない／押せない'); process.exitCode = 5; }
          else {
            await save.click();
            await sleep(5000);
            await page.screenshot({ path: join(TMP, 'note-profile-bio-after.png'), fullPage: true });
            await page.goto('https://note.com/settings/profile', { waitUntil: 'domcontentloaded', timeout: 60000 });
            await sleep(3500);
            const after = await page.locator('textarea[name="editBiography"]').inputValue().catch(() => '(読めず)');
            let pub = null;
            for (let i = 0; i < 6 && pub !== BIO; i++) { pub = publicBio(); if (pub !== BIO) await sleep(4000); }
            console.log(`[4] 保存後の設定画面: ${after}`);
            console.log(`[5] 公開 API: ${pub}`);
            if (after !== BIO || pub !== BIO) { console.error('FAIL: 自己紹介が採用版になっていない'); process.exitCode = 7; }
            else console.log('[done] 自己紹介を採用版にした');
          }
        }
      }
    }
  }
} finally {
  await ctx.close();
}
