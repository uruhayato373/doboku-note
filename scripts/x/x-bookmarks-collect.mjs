#!/usr/bin/env node
/**
 * x-bookmarks-collect.mjs — X（@doboku373）でブックマークした投稿を集め、原本を Drive vault の `Xブックマーク/<日付>/<投稿ID>/` へ置き、
 * 台帳 data/x/bookmarks.json（x.bookmarks）に未判定の行を足す。判定は週次レビューで /x-bookmarks（.claude/skills/x-bookmarks/SKILL.md）。
 * 参考にした実装: stats47 の collect-x-bookmarks.mjs（同じ判定の作り）。
 *
 * 読み取り専用: ブックマークの解除・いいね・投稿はしない。ログインは `npm run auth:login -- --service x` のプロファイルだけを使う。
 * ログインを要る収集（.claude/config/playwright-auth-profiles.json の x.collectors）なので、エージェントのセッションからは動かない。
 * 土曜の収集の段 x-bookmarks が回し、手で取り直すときは運営者が端末から:
 *   node scripts/ops/weekly-collect.mjs --only x-bookmarks
 *
 * 罠:
 *   - リポジトリは公開。台帳には投稿 ID・相手のハッシュ・Drive の置き場だけを書く（ブックマークは X 上でも本人にしか見えない）
 *   - X はブックマークした日時を出さないので、取り込んだ ISO 週で代える
 *   - 凍結対策で、毎週は台帳にある ID に届いた所で止める（--all は初回だけ）
 *
 * usage:
 *   node scripts/x/x-bookmarks-collect.mjs             台帳にある ID に届くまで（新しい分だけ）
 *   node scripts/x/x-bookmarks-collect.mjs --all       最後まで遡り、台帳に無い分を全部（初回）
 *   node scripts/x/x-bookmarks-collect.mjs --dry-run   集めて件数を出すだけ（保存しない）
 *   --limit N  取り込む件数の上限（試走用） / --headed  画面を出す
 *
 * exit: 0 = 成功（新着 0 件を含む） / 1 = 未ログイン・別アカウント・Drive が無い・取得失敗
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { writeDataset } from '../lib/dataset-write.mjs';
import { resolveVaultRoot } from '../lib/drive-vault.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { resolveProfileDir } from '../lib/playwright-auth-profile.mjs';
import { leanContextOptions } from '../lib/playwright-launch.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { sleep } from '../lib/sleep.mjs';
import { externalLinks, isoWeek, mergeCollected, normalizeImageUrls, statusIdFromHref, takeUntilKnown } from '../lib/x-bookmarks.mjs';

const DRIVE_BASE = 'Xブックマーク';
const PAGE_TEXT_MAX = 30000;
const flags = parseCliArgs({ all: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, limit: { type: 'integer' }, headed: { type: 'boolean' } });
const LIMIT = flags.limit ?? Infinity;
const log = (msg) => console.log(`[x-bookmarks] ${msg}`);

/** ブックマークのページを下へ送りながら、見えた投稿を上から順に集める */
async function scrapeBookmarks(page, known, handle) {
  await page.goto('https://x.com/i/bookmarks', { waitUntil: 'domcontentloaded' });
  const account = page.locator('[data-testid="SideNav_AccountSwitcher_Button"]').first();
  await account.waitFor({ state: 'visible', timeout: 20000 }).catch(() => {});
  const accountText = await account.innerText().catch(() => '');
  if (!accountText.split(/\s+/).includes(`@${handle}`)) {
    throw new Error(`@${handle} でログインしていない（画面: ${accountText.replace(/\s+/g, ' ').slice(0, 60) || 'なし'}）。npm run auth:login -- --service x で入り直す`);
  }
  await sleep(4000);
  const seen = new Map();
  let stale = 0;
  for (let i = 0; i < 400 && stale < 8; i++) {
    const batch = await page.evaluate(() =>
      [...document.querySelectorAll('article[data-testid="tweet"]')].map((art) => {
        const time = art.querySelector('time');
        const link = time ? time.closest('a[href*="/status/"]') : null;
        const text = art.querySelector('[data-testid="tweetText"]');
        const quote = [...art.querySelectorAll('div[role="link"]')].find((el) => el.querySelector('[data-testid="tweetText"], img[src*="pbs.twimg.com/media/"]'));
        return {
          href: link ? link.getAttribute('href') : null,
          postedAt: time ? time.getAttribute('datetime') : null,
          text: text ? text.innerText : '',
          linkHrefs: text ? [...text.querySelectorAll('a[href]')].map((a) => a.href) : [],
          cardHrefs: [...art.querySelectorAll('[data-testid="card.wrapper"] a[href]')].map((a) => a.href),
          images: [...art.querySelectorAll('img[src*="pbs.twimg.com/media/"]')].map((img) => img.src),
          hasQuote: Boolean(quote),
        };
      }),
    );
    const before = seen.size;
    for (const b of batch) {
      const sid = statusIdFromHref(b.href);
      if (sid && !seen.has(sid.id)) seen.set(sid.id, { ...b, ...sid });
    }
    stale = seen.size === before ? stale + 1 : 0;
    if (!flags.all && [...seen.keys()].some((id) => known.has(id))) break;
    await page.evaluate(() => window.scrollBy(0, 1800));
    await sleep(2200);
  }
  return [...seen.values()];
}

/** 外部リンクを開き、最終 URL・題名・本文の文字・画面の撮影を取る */
async function captureLink(context, href, dir) {
  const page = await context.newPage();
  fs.mkdirSync(dir, { recursive: true });
  try {
    await page.goto(href, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(3000);
    const finalUrl = page.url();
    const title = await page.title().catch(() => '');
    const text = (await page.locator('body').innerText({ timeout: 5000 }).catch(() => '')).slice(0, PAGE_TEXT_MAX);
    await page.screenshot({ path: path.join(dir, 'screen.png'), fullPage: false }).catch(() => {});
    fs.writeFileSync(path.join(dir, 'page.json'), JSON.stringify({ href, finalUrl, title, capturedAt: new Date().toISOString(), text }, null, 1));
    return /^https?:\/\//.test(finalUrl) ? finalUrl : href;
  } catch (e) {
    fs.writeFileSync(path.join(dir, 'page.json'), JSON.stringify({ href, error: String(e.message || e).slice(0, 300) }, null, 1));
    return href;
  } finally {
    await page.close();
  }
}

/** 引用している先の投稿を開き、URL・本文・リンク・画像を取る（ブックマークの一覧では引用先の URL が出ない） */
async function captureQuote(context, url) {
  const page = await context.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(5000);
    const block = page.locator('article[data-testid="tweet"]').first().locator('div[role="link"]')
      .filter({ has: page.locator('[data-testid="tweetText"], img[src*="pbs.twimg.com/media/"]') }).first();
    if ((await block.count()) === 0) return null;
    await block.click();
    await page.waitForURL(/\/status\/\d+/, { timeout: 15000 }).catch(() => {});
    await sleep(4000);
    const sid = statusIdFromHref(new URL(page.url()).pathname);
    if (!sid) return null;
    const art = page.locator('article[data-testid="tweet"]').first();
    const text = await art.locator('[data-testid="tweetText"]').first().innerText().catch(() => '');
    const hrefs = await art.locator('[data-testid="tweetText"] a[href], [data-testid="card.wrapper"] a[href]').evaluateAll((as) => as.map((a) => a.href));
    const images = await art.locator('img[src*="pbs.twimg.com/media/"]').evaluateAll((is) => is.map((i) => i.src));
    return { url: `https://x.com/${sid.author}/status/${sid.id}`, author: sid.author, text, hrefs, images };
  } catch {
    return null;
  } finally {
    await page.close();
  }
}

const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const listFilesRel = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).filter((rel) => fs.statSync(path.join(dir, rel)).isFile());

/** 手元の作業フォルダを Drive へ写し、全ファイルを読み戻して SHA-256 を照合する。一致しなければ投げる（台帳は書かない） */
function copyToDrive(localDir, target) {
  if (fs.existsSync(target)) throw new Error(`Drive 側に既にある（上書きしない）: ${target}`);
  const files = listFilesRel(localDir);
  const expected = new Map(files.map((rel) => [rel, sha256(path.join(localDir, rel))]));
  fs.cpSync(localDir, target, { recursive: true, errorOnExist: true, force: false });
  for (const [rel, hash] of expected) {
    const copied = path.join(target, rel);
    if (!fs.existsSync(copied) || sha256(copied) !== hash) throw new Error(`Drive の読み戻しの SHA が一致しない: ${rel}`);
  }
  return files.length;
}

async function main() {
  const { handle } = readDataset(REPO_ROOT, 'config.x-account');
  const ledger = readDataset(REPO_ROOT, 'x.bookmarks');
  const known = new Set(ledger.bookmarks.map((b) => b.id));
  const vault = flags.dryRun ? null : resolveVaultRoot();
  if (vault && !vault.root) throw new Error(vault.reason);

  const context = await chromium.launchPersistentContext(resolveProfileDir('x', { cwd: REPO_ROOT, repoRoot: REPO_ROOT }), leanContextOptions({
    headless: !flags.headed, channel: 'chrome', viewport: { width: 1280, height: 1000 },
    locale: 'ja-JP', timezoneId: 'Asia/Tokyo', args: ['--disable-blink-features=AutomationControlled'],
  }));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'x-bookmarks-'));
  try {
    const page = context.pages()[0] || (await context.newPage());
    const seen = await scrapeBookmarks(page, known, handle);
    const { fresh } = takeUntilKnown(seen, known, { all: flags.all });
    const targets = fresh.slice(0, LIMIT);
    log(`画面で見えた ${seen.length} 件 / 台帳に無い ${fresh.length} 件 / 取り込む ${targets.length} 件`);
    if (seen.length === 0 && known.size > 0) throw new Error('ブックマークを 1 件も読めなかった（画面の形が変わった可能性。台帳は書かない）');
    if (flags.dryRun || targets.length === 0) return;

    const date = todayJst();
    let driveRel = `${DRIVE_BASE}/${date}`;
    for (let n = 2; fs.existsSync(path.join(vault.root, driveRel)); n++) driveRel = `${DRIVE_BASE}/${date}-${n}`;
    const collected = [];
    for (const b of targets) {
      const dir = path.join(work, b.id);
      fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
      const url = `https://x.com/${b.author}/status/${b.id}`;
      const quote = b.hasQuote ? await captureQuote(context, url) : null;
      const images = normalizeImageUrls([...b.images, ...(quote?.images ?? [])]);
      for (const [i, src] of images.entries()) {
        const res = await context.request.get(src).catch(() => null);
        if (res && res.ok()) fs.writeFileSync(path.join(dir, 'images', `${i + 1}.jpg`), await res.body());
      }
      const links = externalLinks([...b.linkHrefs, ...b.cardHrefs, ...(quote?.hrefs ?? [])]);
      const linkedUrls = [];
      for (const [i, href] of links.entries()) linkedUrls.push(await captureLink(context, href, path.join(dir, 'links', String(i + 1))));
      if (quote) linkedUrls.unshift(quote.url);
      fs.writeFileSync(path.join(dir, 'post.json'), JSON.stringify({
        id: b.id, url, author: b.author, postedAt: b.postedAt, text: b.text,
        quote: quote && { url: quote.url, author: quote.author, text: quote.text },
        images, linkedUrls: [...new Set(linkedUrls)], collectedAt: new Date().toISOString(),
      }, null, 1));
      collected.push({ id: b.id, author: b.author, postedAt: b.postedAt, driveFolder: `${driveRel}/${b.id}` });
      log(`${b.id} 画像 ${images.length} / リンク ${links.length}${quote ? ' / 引用あり' : ''}`);
    }

    const copied = copyToDrive(work, path.join(vault.root, driveRel));
    log(`Drive へ ${copied} ファイルを写して照合した: ${driveRel}`);
    writeDataset(REPO_ROOT, 'x.bookmarks', mergeCollected(ledger, collected, isoWeek(new Date())));
    log(`台帳に未判定の行を ${collected.length} 件足した（判定は /x-bookmarks）`);
  } finally {
    await context.close();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(`[x-bookmarks] ${e.message || e}`);
  process.exitCode = 1;
});
