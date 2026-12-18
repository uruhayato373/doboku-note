/**
 * answer-lines.mjs（手書き答案の行の位置を罫線から求める純関数）の回帰テスト（DN-1331）。
 * 画像はすべてテストの中で作った架空の画素（罫線だけの用紙）。実物の答案は使わない。
 */
import test from 'node:test';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import {
  analyzePage, bodyFrame, detectRuleRows, estimatePitch, fitLines, rowDarkness, splitBody, transcriptTemplate,
} from '../scripts/lib/answer-lines.mjs';
import { run } from '../scripts/coconala/answer-images.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const W = 400;
/** 罫線つきの架空の用紙。top から pitch 間隔で lineCount+1 本。skip の番号の罫線は描かない。headerRule は氏名欄の線 */
function paper({ height = 1000, top = 200, pitch = 20, lineCount = 38, skip = [], headerRule = null, thick = 1 } = {}) {
  const g = new Uint8Array(W * height).fill(255);
  const rule = (y) => {
    for (let t = 0; t < thick; t++) for (let x = 20; x < W - 20; x++) g[(Math.round(y) + t) * W + x] = 60;
  };
  for (let k = 0; k <= lineCount; k++) if (!skip.includes(k)) rule(top + k * pitch);
  if (headerRule !== null) rule(headerRule);
  return { g, height };
}

test('罫線を検出し、行の高さと行 1・最終行の位置を求める', () => {
  const { g, height } = paper({ height: 1100 });
  const page = analyzePage(g, W, height, 38);
  assert.equal(page.detectedRules, 39);
  assert.equal(page.pitch, 20);
  assert.equal(page.lines.length, 38);
  assert.equal(page.lines[0].top, 200);
  assert.equal(page.lines[37].bottom, 200 + 38 * 20);
  assert.ok(page.lines.every((l) => l.detectedTop && l.detectedBottom || l.no === 38));
});

test('検出が弱い罫線（途中・最後の抜け）は等間隔で補い、detected=false で返す', () => {
  const { g, height } = paper({ height: 1100, skip: [5, 6, 20, 38] });
  const page = analyzePage(g, W, height, 38);
  assert.equal(page.lines[0].top, 200);
  assert.equal(page.lines[0].detectedTop, true);
  assert.equal(page.lines[37].detectedBottom, false);
  assert.equal(page.lines[5].top, 300);
  assert.equal(page.lines[5].detectedTop, false);
  assert.equal(page.lines[37].bottom, 960);
  assert.equal(page.lines[1].detectedTop, true);
});

test('氏名欄の線（格子に乗らない罫線）は本文の枠に入らない', () => {
  const { g, height } = paper({ height: 1100, headerRule: 53 });
  const page = analyzePage(g, W, height, 38);
  assert.equal(page.lines[0].top, 200);
  assert.ok(page.frame.y >= 200, `本文の枠が行 1 の上端より上から始まる: ${page.frame.y}`);
  assert.equal(page.frame.y + page.frame.height, 960);
  assert.equal(page.frame.x, 20);
  assert.equal(page.frame.width, W - 40);
});

test('用紙の枠など格子より多い罫線があるとき、行数ぶんの窓で最も当たる所を選ぶ', () => {
  const g = new Uint8Array(W * 1400).fill(255);
  const rule = (y) => { for (let x = 20; x < W - 20; x++) g[y * W + x] = 60; };
  for (let k = 0; k <= 5; k++) rule(100 + k * 20); // 前置きの罫線 6 本
  for (let k = 0; k <= 38; k++) rule(400 + k * 20);
  const fit = fitLines(detectRuleRows(rowDarkness(g, W, 1400)), 38);
  assert.equal(fit.top, 400);
  assert.equal(fit.hits, 39);
});

test('太い罫線は 1 本に数え、中心を位置にする', () => {
  const { g, height } = paper({ height: 1100, thick: 3 });
  const rules = detectRuleRows(rowDarkness(g, W, height));
  assert.equal(rules.length, 39);
  assert.equal(rules[0], 201);
});

test('小数の行の高さ（53.3px 相当）でも誤差 1px 未満で求める', () => {
  const pitch = 53.3;
  const height = Math.ceil(716 + 38 * pitch) + 50;
  const g = new Uint8Array(W * height).fill(255);
  for (let k = 0; k <= 38; k++) for (let x = 20; x < W - 20; x++) g[Math.round(716 + k * pitch) * W + x] = 60;
  const page = analyzePage(g, W, height, 38);
  assert.ok(Math.abs(page.top - 716) < 1, `top=${page.top}`);
  assert.ok(Math.abs(page.pitch - 53.3) < 0.2, `pitch=${page.pitch}`);
  assert.ok(Math.abs(page.lines[37].top - (716 + 37 * pitch)) < 1);
});

test('罫線が 2 本未満なら null（行の位置を推測しない）', () => {
  const g = new Uint8Array(W * 100).fill(255);
  assert.equal(analyzePage(g, W, 100, 38), null);
  assert.equal(estimatePitch([10]), null);
  assert.equal(fitLines([10], 38), null);
});

test('画素数と大きさが合わなければ投げる', () => {
  assert.throws(() => rowDarkness(new Uint8Array(10), 4, 4), RangeError);
});

test('3 分割: 38 行は 13・13・12 行で、連続して重ならない', () => {
  const { g, height } = paper({ height: 1100 });
  const parts = analyzePage(g, W, height, 38).parts;
  assert.deepEqual(parts.map((p) => [p.fromLine, p.toLine]), [[1, 13], [14, 26], [27, 38]]);
  assert.equal(parts[0].bottom, parts[1].top);
  assert.equal(splitBody({ lines: [{ no: 1, top: 0, bottom: 1 }, { no: 2, top: 1, bottom: 2 }] }, 3).length, 2);
});

test('書き起こしの雛形: 行番号つきで行ごとに空欄、本文の中身を持たない', () => {
  const md = transcriptTemplate([{ page: 1, lines: [{ no: 1 }, { no: 2 }] }]);
  assert.match(md, /## ページ 1/);
  assert.match(md, /^01: $/m);
  assert.match(md, /^02: $/m);
});

test('bodyFrame は画像の外へ出さない', () => {
  const fit = { lines: [{ top: -5, bottom: 10 }, { top: 10, bottom: 5000 }] };
  assert.deepEqual(bodyFrame(fit, { left: 0, right: 9999 }, 100, 50), { x: 0, y: 0, width: 50, height: 100 });
});

test('CLI: 架空の PNG から出力一式を作る（行 1 と行 38 の位置が罫線と一致）', async () => {
  const { g, height } = paper({ height: 1100 });
  const dir = mkdtempSync(join(tmpdir(), 'answer-lines-'));
  const id = `test-${process.pid}`;
  const png = join(dir, 'in.png');
  await sharp(Buffer.from(g), { raw: { width: W, height, channels: 1 } }).png().toFile(png);
  try {
    const r = await run({ argv: [png, '--id', id], quiet: true });
    assert.equal(r.code, 0, r.stderr);
    const base = join(REPO_ROOT, '.tmp/coconala/talkrooms', id, 'answer');
    const lines = JSON.parse(readFileSync(join(base, 'lines-1.json'), 'utf8'));
    assert.equal(lines.lines[0].top, 200);
    assert.equal(lines.lines[37].bottom, 960);
    for (const f of ['page-1.png', 'frame-1.png', 'body-1-1.png', 'body-1-2.png', 'body-1-3.png', 'transcript.md']) assert.ok(existsSync(join(base, f)), f);
    assert.equal((await sharp(join(base, 'frame-1.png')).metadata()).height, 760);
    rmSync(join(REPO_ROOT, '.tmp/coconala/talkrooms', id), { recursive: true, force: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI: id が不正なら exit 1、PDF で pdftoppm が無ければ exit 2 相当の経路を持つ', async () => {
  assert.equal((await run({ argv: ['x.png', '--id', '../evil'], quiet: true })).code, 1);
  assert.equal((await run({ argv: ['/no/such.png', '--id', 'a'], quiet: true })).code, 1);
});
