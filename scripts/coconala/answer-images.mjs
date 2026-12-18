#!/usr/bin/env node
/**
 * answer-images.mjs — 手書き答案（スキャン PDF・画像）から、行の位置・本文の切り出し・書き起こしの雛形を作る（DN-1331）。
 * ---------------------------------------------------------------------------
 * 用途: ココナラの手書き答案（Adobe Scan の PDF など）を読むとき、毎回その場で組んでいた
 *   pdftoppm → 罫線の検出 → 本文の 3 分割 → 目で読む、を 1 コマンドにする。`pdftotext` は手書きでは文字が崩れて使えない。
 *   `coconala-talkroom` で添付を取得した後に呼ぶ（手順は coconala-operations.md の受注フロー）。
 *
 * 使い方:
 *   node scripts/coconala/answer-images.mjs <答案の PDF か画像> --id <talkroomId> [--lines 38] [--dpi 250]
 *
 * 出力（.tmp/coconala/talkrooms/{id}/answer/ だけ。個人情報をリポジトリに入れない）:
 *   page-N.png        高解像度のページ画像（PDF は pdftoppm で書き出す）
 *   lines-N.json      行ごとの位置（上端・下端・罫線を検出できたか）と本文の枠・分割
 *   body-N-K.png      本文を 3 分割した画像（目で読む用）
 *   frame-N.png       本文の枠だけの画像（氏名・受験番号の欄を外してある。tensaku の PDF が使う）
 *   transcript.md     行番号つきの書き起こしの雛形（行ごとに空欄）
 *
 * 罠:
 *   - 罫線の検出が弱い行（かすれ・書き込みで隠れた行）は等間隔で補う。lines-N.json の detectedTop が false の行は補った行
 *   - 判定の下限（暗い画素の割合 0.4）は scripts/lib/answer-lines.mjs。用紙が傾いている・罫線が薄いと検出が減る。
 *     罫線が 2 本未満なら exit 1（行の位置を推測しない）。出力の画像は必ず目で見て行 1 と最終行を確かめる
 *   - pdftoppm が無ければ何が要るかを出して exit 2（macOS は brew install poppler）
 * exit: 0=成功 / 1=罫線を検出できない・入力の誤り / 2=必要な外部コマンドが無い
 * ---------------------------------------------------------------------------
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { createOutput, isCliEntry, runAsCli } from '../lib/cli-run.mjs';
import { formatJson } from '../lib/json-io.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { analyzePage, transcriptTemplate } from '../lib/answer-lines.mjs';

const SPEC = {
  id: { type: 'string' },
  lines: { type: 'integer', default: 38 },
  dpi: { type: 'integer', default: 250 },
};

/** 外部コマンドが入っているか（見つからないときだけ false） */
function hasCommand(cmd) {
  const r = spawnSync(cmd, ['-v'], { encoding: 'utf8' });
  return !(r.error && r.error.code === 'ENOENT');
}

/** PDF を pdftoppm で 1 ページずつ PNG にして、書き出した PNG のパス（ページ順）を返す */
function rasterizePdf(pdf, outDir, dpi) {
  const prefix = join(outDir, 'page');
  const r = spawnSync('pdftoppm', ['-r', String(dpi), '-png', pdf, prefix], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`pdftoppm が失敗した（status ${r.status}）: ${r.stderr}`);
  // pdftoppm は page-1.png・page-01.png のように桁を揃えるので、番号で並べて page-N.png に付け直す
  return readdirSync(outDir)
    .filter((f) => /^page-\d+\.png$/.test(f))
    .sort((a, b) => parseInt(a.slice(5), 10) - parseInt(b.slice(5), 10))
    .map((f) => join(outDir, f));
}

export async function run({ argv = process.argv.slice(2), quiet = false } = {}) {
  const out = createOutput({ quiet });
  const args = parseCliArgs(SPEC, argv);
  const input = args._[0];
  if (!input || !args.id || !/^[A-Za-z0-9_-]+$/.test(args.id)) {
    out.error('使い方: answer-images.mjs <答案の PDF か画像> --id <talkroomId（英数字・-・_）> [--lines 38] [--dpi 250]');
    return out.result(1);
  }
  const src = resolve(input);
  if (!existsSync(src)) {
    out.error(`入力が無い: ${src}`);
    return out.result(1);
  }
  const isPdf = extname(src).toLowerCase() === '.pdf';
  if (isPdf && !hasCommand('pdftoppm')) {
    out.error('pdftoppm が無い。PDF を画像にするのに poppler が要る（macOS: brew install poppler）。画像（PNG）を直接渡すなら不要');
    return out.result(2);
  }
  const outDir = join(REPO_ROOT, '.tmp/coconala/talkrooms', args.id, 'answer');
  mkdirSync(outDir, { recursive: true });
  const pages = isPdf ? rasterizePdf(src, outDir, args.dpi) : [src];
  if (pages.length === 0) {
    out.error('ページ画像を 1 枚も得られなかった');
    return out.result(1);
  }

  const transcriptPages = [];
  let failed = 0;
  for (let i = 0; i < pages.length; i++) {
    const n = i + 1;
    const pagePng = join(outDir, `page-${n}.png`);
    const img = sharp(pages[i]);
    if (pages[i] !== pagePng) await img.clone().png().toFile(pagePng);
    const { data, info } = await img.clone().greyscale().raw().toBuffer({ resolveWithObject: true });
    const page = analyzePage(data, info.width, info.height, args.lines);
    if (!page) {
      out.error(`ページ ${n}: 罫線を 2 本以上検出できない（行の位置は推測しない）。画像を目で確認する`);
      failed++;
      continue;
    }
    const f = page.frame;
    await sharp(pagePng).extract({ left: f.x, top: f.y, width: f.width, height: f.height }).toFile(join(outDir, `frame-${n}.png`));
    for (const p of page.parts) {
      const top = Math.max(0, Math.floor(p.top));
      const height = Math.min(info.height - top, Math.ceil(p.bottom) - top);
      await sharp(pagePng).extract({ left: f.x, top, width: f.width, height }).toFile(join(outDir, `body-${n}-${p.part}.png`));
    }
    writeFileSync(join(outDir, `lines-${n}.json`), formatJson({ page: n, dpi: args.dpi, frameImage: `frame-${n}.png`, ...page }));
    transcriptPages.push({ page: n, lines: page.lines });
    const weak = page.lines.filter((l) => !l.detectedTop).length;
    out.log(`ページ ${n}: 罫線 ${page.detectedRules} 本検出・行の高さ ${page.pitch}px・行1の上端 ${page.top}px・補った行の上端 ${weak}/${page.lines.length}`);
  }
  writeFileSync(join(outDir, 'transcript.md'), transcriptTemplate(transcriptPages));
  out.log(`出力: ${outDir}（ページ ${pages.length} 件中 ${pages.length - failed} 件で行の位置を求めた）`);
  return out.result(failed > 0 ? 1 : 0);
}

if (isCliEntry(import.meta.url)) runAsCli(run);
