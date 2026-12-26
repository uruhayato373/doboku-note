#!/usr/bin/env node
/**
 * audit-ad-safety.mjs — ビルド済みの全ページを画面幅ごとに描画し、固定・追従の操作部品と AdSense の枠の重なり、横はみ出し、描画の失敗を数える。
 * 使い方（先に `npm run build` と `npm run serve`。全ページ × 2 幅。--shard 1/2 のように分けて並行できる）:
 *   npm run audit-ad-safety                                    # 全ページ × 390x844・1366x768
 *   npm run audit-ad-safety -- --routes /search,/practice      # 一部だけ
 *   npm run audit-ad-safety -- --routes-file .tmp/list.txt --viewports 320x640,1024x768,1440x900
 *   npm run audit-ad-safety -- --resume                        # 途中から（成功した行は飛ばし、失敗した行は回し直す。ビルド・コードの版・幅・設定が前と違えば全部回し直す）
 *   npm run audit-ad-safety -- --changed src/a.tsx,content/site/x/y/article.mdx  # 変更の影響があるページだけ（範囲が分からないファイルがあれば全ページ）
 *   npm run audit-ad-safety -- --screens                       # 初期画面も撮る（.tmp/ad-safety/<name>/screens）
 * 読む人: 固定部品・広告の枠・右の欄を変えた PR の担当。代表ページは CI の e2e/ad-safety.spec.ts が見る。
 * 罠: 外部への要求（広告・計測・画像）はすべて止める。枠は手元の目印の寸法で、実際の広告の寸法・配信・視認性は分からない。
 * exit: 0=全件合格 / 1=不合格あり / 2=検査不成立（対象 0 件・手元の配信でない・未検査が残る）
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { chromium } from 'playwright';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { isPreviewHost } from '../../src/lib/preview-host.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { judgeAdSafety, readPageStateInPage, sweepAdSafetyInPage } from '../lib/ad-safety-inspect.mjs';
import { resumeMismatch, routesForChanges, summarizeRun } from '../lib/ad-safety-run.mjs';
import { parseRouteTable } from '../lib/legacy-routes.mjs';

const TAG = '[audit-ad-safety]';
const NOT_PAGES = /^\/(?:404|_not-found|google[0-9a-f]+)$/;
/** 寸法を持たない画像。img の width・height から高さが決まる（1x1 の画像だと縦横比が潰れる） */
const BLANK_IMAGE = '<svg xmlns="http://www.w3.org/2000/svg"/>';

/** out/ の HTML のパスを公開 URL のパスにする */
export function routeOfHtml(file) {
  const path = `/${file.replaceAll('\\', '/').replace(/\.html$/, '')}`;
  return path === '/index' ? '/' : path.replace(/\/index$/, '');
}

export function listBuiltRoutes(outDir) {
  return listFiles(outDir, { ext: '.html' })
    .map((file) => routeOfHtml(relative(outDir, file))).filter((route) => !NOT_PAGES.test(route)).sort();
}

export const parseViewports = (text) => text.split(',').map((v) => {
  const [width, height] = v.split('x').map(Number);
  if (!(width > 0 && height > 0)) throw new Error(`画面幅の書き方が違う: ${v}`);
  return { width, height, key: `${width}x${height}` };
});

async function inspect(context, base, route, viewport, screenPath) {
  const page = await context.newPage();
  const failedAssets = [];
  page.on('requestfailed', (r) => { if (r.url().startsWith(base) && ['script', 'stylesheet'].includes(r.resourceType())) failedAssets.push(r.url()); });
  page.on('response', (r) => { if (r.url().startsWith(base) && r.status() >= 400 && ['script', 'stylesheet'].includes(r.request().resourceType())) failedAssets.push(`${r.status()} ${r.url()}`); });
  try {
    const response = await page.goto(base + route, { waitUntil: 'load', timeout: 45_000 });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-adsense]')].every((el) => el.hasAttribute('data-adsense-preview')), null, { timeout: 15_000, polling: 50 }).catch(() => {});
    if (screenPath) await page.screenshot({ path: screenPath, type: 'jpeg', quality: 45 });
    let state = await page.evaluate(readPageStateInPage);
    // 追従するかは目次と枠の高さが決まってから変わる。はみ出して見えたら落ち着いてから測り直す
    if (state.follow?.sticky && state.follow.height > viewport.height) {
      await page.waitForTimeout(650);
      state = { ...(await page.evaluate(readPageStateInPage)), followSettled: true };
    }
    const sweeps = [await page.evaluate(sweepAdSafetyInPage, {})];
    if (state.questionJump) sweeps.push(await page.evaluate(sweepAdSafetyInPage, { expand: true, maxSlots: 2 }));
    const result = { status: response?.status() ?? 0, contentType: response?.headers()['content-type'] ?? '', state, sweeps, failedAssets, viewport };
    return { route, ...result, viewport: viewport.key, issues: judgeAdSafety(result) };
  } catch (error) {
    return { route, viewport: viewport.key, issues: [`検査できない: ${String(error.message).split('\n')[0]}`], incomplete: true };
  } finally {
    await page.close();
  }
}

/** ビルドの識別子（out/_next/static/<BUILD_ID>）。分からなければ null */
export function buildIdOf(outDir) {
  const dir = join(outDir, '_next', 'static');
  if (!existsSync(dir)) return null;
  const ids = readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !['chunks', 'media', 'css'].includes(d.name)).map((d) => d.name);
  return ids.length === 1 ? ids[0] : null;
}

/** 検査の版: コミットと、検査の中身（このファイルと判定）の指紋 */
function codeVersion() {
  try {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
    const hash = createHash('sha256');
    for (const f of ['scripts/checks/audit-ad-safety.mjs', 'scripts/lib/ad-safety-inspect.mjs', 'scripts/lib/ad-safety-run.mjs']) hash.update(readFileSync(join(REPO_ROOT, f)));
    return `${head}:${hash.digest('hex').slice(0, 12)}`;
  } catch {
    return null;
  }
}

async function main() {
  const args = parseCliArgs({
    base: { type: 'string', default: 'http://localhost:3025' }, out: { type: 'string', default: join(REPO_ROOT, 'out') },
    viewports: { type: 'string', default: '390x844,1366x768' }, routes: { type: 'string' }, 'routes-file': { type: 'string' },
    name: { type: 'string', default: 'latest' }, concurrency: { type: 'integer', default: 5 }, resume: { type: 'boolean' }, screens: { type: 'boolean' }, shard: { type: 'string', default: '1/1' }, changed: { type: 'string' },
  });
  if (!isPreviewHost(new URL(args.base).hostname)) { console.error(`${TAG} 手元の配信だけを検査する: ${args.base}`); process.exitCode = 2; return; }
  const [shard, shards] = args.shard.split('/').map(Number);
  let scoped = args.routes ? args.routes.split(',') : args.routesFile ? readFileSync(args.routesFile, 'utf8').split('\n').map((s) => s.trim()).filter(Boolean) : null;
  if (args.changed !== null && !scoped) {
    const articles = parseRouteTable(readFileSync(join(REPO_ROOT, 'public/_redirects'), 'utf8'));
    const choice = routesForChanges(args.changed.split(',').map((s) => s.trim()).filter(Boolean), articles);
    console.log(`${TAG} 変更の影響: ${choice.all ? `全ページ（${choice.reason}）` : `${choice.routes.length} ページ`}`);
    if (!choice.all) scoped = choice.routes;
  }
  const routes = (scoped ?? listBuiltRoutes(args.out)).filter((_, i) => i % shards === shard - 1);
  if (!routes.length) { console.error(`${TAG} 検査不成立: 対象が 0 件（npm run build をしたか）`); process.exitCode = 2; return; }
  const viewports = parseViewports(args.viewports);
  if (!routes.length) { console.error(`${TAG} 対象 0 件`); process.exitCode = 2; return; }
  const dir = join(REPO_ROOT, '.tmp', 'ad-safety', args.name);
  mkdirSync(join(dir, 'screens'), { recursive: true });
  const file = join(dir, 'results.jsonl');
  const metaFile = join(dir, 'run.json');
  const meta = { build: buildIdOf(args.out), version: codeVersion(), viewports: viewports.map((v) => v.key), base: args.base, screens: Boolean(args.screens) };
  let resume = args.resume;
  if (resume) {
    const mismatch = resumeMismatch(existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : null, meta);
    if (mismatch.length) { console.log(`${TAG} 前の結果は引き継がない（${mismatch.join('・')} が違う）`); resume = false; }
  }
  if (!resume) rmSync(file, { force: true });
  writeFileSync(metaFile, `${JSON.stringify(meta)}\n`);
  const readRows = () => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  // 同じページを回し直したら後の行が正しい
  const latest = () => new Map(readRows().map((r) => [`${r.viewport} ${r.route}`, r]));
  const done = latest();
  // 画面の更新の待ちを外して掃引を速くする（位置ごとに描画を待つのは変えない）。1 つのブラウザで同時に開くと手前でないページの描画が待たされるので、並行の数だけブラウザを分ける
  const browsers = await Promise.all(Array.from({ length: args.concurrency }, () => chromium.launch({ args: ['--disable-frame-rate-limit', '--disable-gpu-vsync'] })));
  for (const viewport of viewports) {
    const contexts = await Promise.all(browsers.map(async (browser) => {
      const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, ...(viewport.width < 768 ? { hasTouch: true, isMobile: true } : {}) });
      await context.route((url) => !url.href.startsWith(args.base), (r) => (r.request().resourceType() === 'image' ? r.fulfill({ contentType: 'image/svg+xml', body: BLANK_IMAGE }) : r.abort()));
      return context;
    }));
    const queue = routes.filter((route) => done.get(`${viewport.key} ${route}`)?.issues.length !== 0);
    let finished = 0;
    await Promise.all(Array.from({ length: args.concurrency }, async (_, worker) => {
      for (let route = queue.shift(); route; route = queue.shift()) {
        const screen = args.screens ? join(dir, 'screens', `${viewport.key}${route === '/' ? '/home' : route}`.replaceAll('/', '__') + '.jpg') : null;
        appendFileSync(file, `${JSON.stringify(await inspect(contexts[worker], args.base, route, viewport, screen))}\n`);
        finished += 1;
        if (finished % 250 === 0) console.log(`${TAG} ${viewport.key} ${finished} 件`);
      }
    }));
    await Promise.all(contexts.map((context) => context.close()));
  }
  await Promise.all(browsers.map((browser) => browser.close()));

  const { expected, incomplete, failed, passed, rows, exitCode } = summarizeRun(readRows(), routes, viewports.map((v) => v.key));
  const kinds = new Map();
  for (const r of failed) for (const issue of r.issues) { const k = `${r.viewport} ${issue.replace(/\d+px/, 'Npx')}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  const positions = rows.reduce((n, r) => n + (r.sweeps ?? []).reduce((m, s) => m + s.positions, 0), 0);
  console.log(`${TAG} 対象 ${expected}（${routes.length} ページ × ${viewports.length} 幅）/ 実検査 ${expected - incomplete} / 合格 ${passed} / 不合格 ${failed.length} / 未検査 ${incomplete} / 掃引した位置 ${positions}`);
  for (const [k, n] of [...kinds].sort((a, b) => b[1] - a[1])) console.log(`  ${n}  ${k}`);
  for (const r of rows.filter((row) => row.issues.length).slice(0, 15)) console.log(`  - ${r.viewport} ${r.route}: ${r.issues.join(' / ')}`);
  console.log(`${TAG} 記録: ${relative(REPO_ROOT, file)}`);
  process.exitCode = exitCode;
}

if (isCliEntry(import.meta.url)) await main();
