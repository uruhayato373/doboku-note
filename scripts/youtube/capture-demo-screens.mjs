#!/usr/bin/env node
/**
 * capture-demo-screens.mjs — 実演の動画パックの実画面を撮る。storyboard の visual.art.type=screen の場面ごとに、
 * art.capture（開くパスと操作）を新しいブラウザで順に行い、1150×640 の比で art.source（.tmp/media/ 配下）へ保存する。
 * ログインや保存済みのブラウザは使わない。撮ったあと render-longform で描く。
 *
 * Usage: node scripts/youtube/capture-demo-screens.mjs --pack-dir content/sns/video-packs/{exam}/{slug} [--base http://localhost:3034]
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { chromium } from 'playwright';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const args = parseCliArgs({ 'pack-dir': { type: 'string' }, base: { type: 'string', default: 'http://localhost:3034' } });
if (!args.packDir) throw new Error('--pack-dir が必要');
const board = JSON.parse(readFileSync(resolve(REPO_ROOT, args.packDir, 'storyboard.json'), 'utf8'));
const shots = board.scenes.filter((s) => s.visual?.art?.type === 'screen');
if (!shots.length) { console.error('撮る場面が 0 件'); process.exit(2); }

const VIEW = { width: 640, height: 1400 };
const browser = await chromium.launch();
try {
  for (const scene of shots) {
    const { source, capture } = scene.visual.art;
    if (!source.startsWith('.tmp/media/')) throw new Error(`${scene.sceneId}: source は .tmp/media/ 配下`);
    const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: 2, reducedMotion: 'reduce' });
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
      else await locate(step.click).click();
      await page.waitForTimeout(500);
    }
    await page.mouse.move(0, 0);
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
    const target = await locate(capture.top).boundingBox();
    if (!target) throw new Error(`${scene.sceneId}: 撮る位置が見つからない`);
    if (capture.mark) await locate(capture.mark).evaluate((el) => { el.style.outline = '5px solid #D9480F'; el.style.outlineOffset = '3px'; });
    const width = capture.width ?? 608;
    const clip = { x: (VIEW.width - width) / 2, y: Math.max(0, target.y - (capture.margin ?? 14)), width, height: (width * 640) / 1150 };
    const out = resolve(REPO_ROOT, source);
    mkdirSync(dirname(out), { recursive: true });
    await page.screenshot({ path: out, clip, fullPage: true });
    console.log(`✓ ${scene.sceneId} → ${source}`);
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(`撮影 ${shots.length} 場面`);
