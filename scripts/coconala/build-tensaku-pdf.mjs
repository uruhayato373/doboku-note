#!/usr/bin/env node
/**
 * build-tensaku-pdf.mjs — 添削・診断の結果の PDF を JSON から作る（DN-1330）。
 * ---------------------------------------------------------------------------
 * 用途: 判定・優先して直したい箇所・観点表・次の一歩・答案への印（行の黄色・番号・設問ごとの行数の括弧）を、
 *   A4 の PDF にする。2026-11 は診断のたびに HTML を組んで Playwright の page.pdf で出し、見出しだけがページの下に
 *   残る崩れを目で直していた。その手順を決まった形にする。
 *
 * 使い方:
 *   node scripts/coconala/build-tensaku-pdf.mjs <report.json> --id <talkroomId> [--lines-json lines-1.json] [--max-pages 6] [--html-only]
 *   report.json の形は scripts/lib/tensaku-pdf.mjs の TensakuReportSchema（見本 tests/fixtures/tensaku-pdf/sample-report.json）。
 *   答案の印を入れるときは answer-images.mjs の lines-N.json を --lines-json に渡す（同じ場所の frame-N.png を使う）。
 *
 * 出力（.tmp/coconala/talkrooms/{id}/ だけ）: tensaku.html・tensaku.pdf
 *
 * 罠:
 *   - 答案の画像は本文の枠（frame-N.png）だけ使う。氏名・受験番号の欄は行 1 の上にあるので、枠で切れば入らない。
 *     lines-N.json に frameImage が無い・枠が行 1 の上端より上から始まるときは止める
 *   - 検査（ページ数・見出しの孤立・指摘と印の数・note や URL の混入）に落ちたら PDF を残したまま exit 1。送らない
 *   - 検査に pdftotext（poppler）が要る。無ければ exit 2。PDF 化は Playwright の chromium（ローカルの HTML だけ・ネットワークへは出ない）。起動できなければ exit 2
 * exit: 0=合格 / 1=入力の誤り・検査に落ちた / 2=必要な外部コマンド・ブラウザが無い
 * ---------------------------------------------------------------------------
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { createOutput, isCliEntry, runAsCli } from '../lib/cli-run.mjs';
import { parseJson } from '../lib/json-io.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { inspectOutput, renderHtml, validateReport } from '../lib/tensaku-pdf.mjs';

const SPEC = {
  id: { type: 'string' },
  'lines-json': { type: 'string' },
  'max-pages': { type: 'integer', default: 6 },
  'html-only': { type: 'boolean' },
};

const readJsonFile = (p) => parseJson(readFileSync(p, 'utf8'), p);

/** 答案の画像と行の位置を読む。氏名欄が入っていないことを確かめる */
export function loadAnswerContext(linesJsonPath) {
  const data = readJsonFile(linesJsonPath);
  if (!data.frameImage || !data.frame || !Array.isArray(data.lines)) throw new Error('lines-N.json に frameImage・frame・lines が無い（answer-images.mjs の出力を渡す）');
  if (data.frame.y < Math.floor(data.lines[0].top)) throw new Error('本文の枠が行 1 の上端より上から始まっている（氏名・受験番号の欄が入る）');
  const png = join(dirname(linesJsonPath), data.frameImage);
  if (!existsSync(png)) throw new Error(`枠の画像が無い: ${png}`);
  return { lines: data.lines, frame: data.frame, imageDataUri: `data:image/png;base64,${readFileSync(png).toString('base64')}` };
}

async function htmlToPdf(htmlPath, pdfPath) {
  const { chromium } = await import('playwright');
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch {
    browser = await chromium.launch({ headless: true, channel: 'chrome' });
  }
  try {
    const page = await browser.newPage();
    // ローカルの HTML と埋め込みの画像だけ。外へは出ない
    await page.route('**/*', (route) => (/^(file|data|about):/.test(route.request().url()) ? route.continue() : route.abort()));
    await page.goto(`file://${htmlPath}`);
    await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
}

function pdfPageTexts(pdfPath) {
  const info = spawnSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
  const pages = Number(/Pages:\s+(\d+)/.exec(info.stdout || '')?.[1] || 0);
  const texts = [];
  for (let p = 1; p <= pages; p++) {
    texts.push(spawnSync('pdftotext', ['-f', String(p), '-l', String(p), '-layout', pdfPath, '-'], { encoding: 'utf8' }).stdout || '');
  }
  return texts;
}

const missing = (cmd) => spawnSync(cmd, ['-v'], { encoding: 'utf8' }).error?.code === 'ENOENT';

export async function run({ argv = process.argv.slice(2), quiet = false } = {}) {
  const out = createOutput({ quiet });
  const args = parseCliArgs(SPEC, argv);
  const input = args._[0];
  if (!input || !args.id || !/^[A-Za-z0-9_-]+$/.test(args.id) || !existsSync(resolve(input))) {
    out.error('使い方: build-tensaku-pdf.mjs <report.json> --id <talkroomId> [--lines-json lines-1.json] [--max-pages 6] [--html-only]');
    return out.result(1);
  }
  const { report, errors } = validateReport(readJsonFile(resolve(input)));
  if (errors.length) {
    out.error(`入力の誤り ${errors.length} 件:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
    return out.result(1);
  }
  let ctx = null;
  if (report.answer) {
    if (!args.linesJson) {
      out.error('answer があるのに --lines-json が無い（answer-images.mjs の lines-N.json を渡す）');
      return out.result(1);
    }
    try {
      ctx = loadAnswerContext(resolve(args.linesJson));
    } catch (e) {
      out.error(e.message);
      return out.result(1);
    }
  }
  const html = renderHtml(report, ctx);
  const dir = join(REPO_ROOT, '.tmp/coconala/talkrooms', args.id);
  mkdirSync(dir, { recursive: true });
  const htmlPath = join(dir, 'tensaku.html');
  writeFileSync(htmlPath, html);
  const pre = inspectOutput({ report, html, pageTexts: null });
  if (pre.length) {
    out.error(`HTML の検査に落ちた:\n${pre.map((e) => `  - ${e}`).join('\n')}`);
    return out.result(1);
  }
  if (args.htmlOnly) {
    out.log(`HTML のみ出力: ${htmlPath}（PDF 化と改ページの検査は未実施）`);
    return out.result(0);
  }
  if (missing('pdftotext') || missing('pdfinfo')) {
    out.error('pdftotext・pdfinfo が無い。改ページの検査に poppler が要る（macOS: brew install poppler）');
    return out.result(2);
  }
  const pdfPath = join(dir, 'tensaku.pdf');
  try {
    await htmlToPdf(htmlPath, pdfPath);
  } catch (e) {
    out.error(`PDF 化に失敗（Playwright の chromium を起動できない可能性: npx playwright install chromium）: ${e.message.split('\n')[0]}`);
    return out.result(2);
  }
  const pageTexts = pdfPageTexts(pdfPath);
  const errs = inspectOutput({ report, html, pageTexts, maxPages: args.maxPages });
  if (errs.length) {
    out.error(`PDF の検査に落ちた（${pdfPath}）:\n${errs.map((e) => `  - ${e}`).join('\n')}`);
    return out.result(1);
  }
  out.log(`合格: ${pdfPath}（${pageTexts.length} ページ・指摘 ${report.findings.length} 件・答案の印 ${report.answer ? report.answer.marks.length : 0} 個）`);
  return out.result(0);
}

if (isCliEntry(import.meta.url)) runAsCli(run);
