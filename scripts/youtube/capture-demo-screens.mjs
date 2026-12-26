#!/usr/bin/env node
/**
 * capture-demo-screens.mjs — 実演の動画パックの実画面を撮る。storyboard の visual.art.type=screen の場面ごとに、
 * art.capture（開くパスと操作）を新しいブラウザで順に行い、1150×640 の比で art.source（.tmp/media/ 配下）へ保存し、
 * 撮影元のパスと画像の sha を pop-image.json の screenCaptures に記録する（欠けや食い違いは描画と関門が止める）。
 * ログインや保存済みのブラウザは使わない。
 *
 * 本番で撮り直す手順（--pack-dir を省くと実画面を持つ全パック）:
 *   npm run capture-demo-screens -- --base https://doboku-note.com
 *   → パックごとに video-factory の render → 全場面シートの画面確認（video-review）→ audio-check → wire → gate
 *
 * Usage: npm run capture-demo-screens -- [--pack-dir content/sns/video-packs/{exam}/{slug}] [--base http://localhost:3034]
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { readJson, writeJson } from '../lib/json-io.mjs';
import { screenCaptureHash } from '../lib/longform-pop-images.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const args = parseCliArgs({ 'pack-dir': { type: 'string' }, base: { type: 'string', default: 'http://localhost:3034' } });
const PACKS = 'content/sns/video-packs';
const screenScenes = (dir) => readJson(REPO_ROOT, `${dir}/storyboard.json`).scenes.filter((s) => s.visual?.art?.type === 'screen');
const dirs = args.packDir ? [args.packDir] : readdirSync(resolve(REPO_ROOT, PACKS), { withFileTypes: true }).filter((d) => d.isDirectory())
  .flatMap((exam) => readdirSync(resolve(REPO_ROOT, PACKS, exam.name)).map((work) => join(PACKS, exam.name, work)))
  .filter((dir) => existsSync(resolve(REPO_ROOT, dir, 'storyboard.json')) && screenScenes(dir).length);
const shots = dirs.flatMap((dir) => screenScenes(dir).map((scene) => ({ dir, scene })));
if (!shots.length) { console.error('撮る場面が 0 件'); process.exit(2); }

// スマホ幅で撮る。幅が狭いほど 1920 の画面で文字が大きくなり、スマホで読める（420px → 約 2.7 倍）
const VIEW = { width: 440, height: 1400 };
const browser = await chromium.launch();
try {
  for (const { dir, scene } of shots) {
    const { source, capture } = scene.visual.art;
    if (!source.startsWith('.tmp/media/')) throw new Error(`${scene.sceneId}: source は .tmp/media/ 配下`);
    // 広い切り出しは画面幅も広げる（広げないと切り出しが画面からはみ出し、左右に余白が出る）
    const viewport = { ...VIEW, width: Math.max(VIEW.width, (capture.width ?? 0) + 20) };
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(args.base + capture.path, { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important} header{position:static!important}' });
    await page.waitForTimeout(1200);
    const locate = (target) => (target.button
      ? page.locator('main button:visible').filter({ hasText: new RegExp(target.button, 'u') }).first()
      : target.text ? page.locator('main').getByText(new RegExp(target.text, 'u')).first() : page.locator(target.css).first());
    for (const step of capture.steps ?? []) {
      if (step.check) await locate(step.check).check();
      else if (step.select) await locate(step.select).selectOption({ label: step.select.label });
      else if (step.fill) await locate(step.fill).fill(step.fill.value);
      else await locate(step.click).click();
      await page.waitForTimeout(500);
    }
    await page.mouse.move(0, 0);
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
    const target = await locate(capture.top).boundingBox();
    if (!target) throw new Error(`${scene.sceneId}: 撮る位置が見つからない`);
    if (capture.mark) await locate(capture.mark).evaluate((el) => { el.style.outline = '5px solid #D9480F'; el.style.outlineOffset = '3px'; });
    const width = capture.width ?? 420;
    const clip = { x: (viewport.width - width) / 2, y: Math.max(0, target.y - (capture.margin ?? 14)), width, height: (width * 640) / 1150 };
    const out = resolve(REPO_ROOT, source);
    mkdirSync(dirname(out), { recursive: true });
    await page.screenshot({ path: out, clip, fullPage: true });
    const file = `${dir}/pop-image.json`;
    const pop = existsSync(resolve(REPO_ROOT, file)) ? readJson(REPO_ROOT, file) : {};
    (pop.screenCaptures ??= {})[scene.sceneId] = {
      base: args.base, path: capture.path, source, captureSha256: screenCaptureHash(capture),
      sha256: createHash('sha256').update(readFileSync(out)).digest('hex'), capturedAt: new Date().toISOString(),
    };
    writeJson(REPO_ROOT, file, pop);
    console.log(`✓ ${scene.sceneId} → ${source}`);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`撮影 ${shots.length} 場面`);
