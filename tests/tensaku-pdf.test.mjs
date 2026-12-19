/**
 * tensaku-pdf.mjs（添削・診断の結果 PDF）の回帰テスト（DN-1330）。
 * JSON の見本は tests/fixtures/tensaku-pdf/sample-report.json（すべて架空）。PDF 化まで通すテストは、Playwright の
 * chromium と poppler（pdftotext）が無い環境では飛ばす（飛ばした件数を出す）。
 */
import test from 'node:test';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { run as runAnswer } from '../scripts/coconala/answer-images.mjs';
import { run as runBuild } from '../scripts/coconala/build-tensaku-pdf.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { countRendered, findOrphanHeadings, inspectOutput, overlayBox, renderHtml, validateReport } from '../scripts/lib/tensaku-pdf.mjs';

const FIXTURE = join(REPO_ROOT, 'tests/fixtures/tensaku-pdf/sample-report.json');
const sample = () => JSON.parse(readFileSync(FIXTURE, 'utf8'));
// 38 行・行の高さ 20・行 1 の上端 200・氏名欄ふうの線が上にある、架空の用紙の位置
const LINES = Array.from({ length: 38 }, (_, i) => ({ no: i + 1, top: 200 + i * 20, bottom: 220 + i * 20 }));
const FRAME = { x: 20, y: 200, width: 360, height: 760 };
const CTX = { lines: LINES, frame: FRAME, imageDataUri: 'data:image/png;base64,AAAA' };

test('見本の JSON は検査を通る', () => {
  const { errors } = validateReport(sample());
  assert.deepEqual(errors, []);
});

test('型の誤り・番号の不一致・範囲外・外部誘導を止める', () => {
  const bad = sample();
  bad.answer.marks[2].no = 9;
  assert.match(validateReport(bad).errors.join('\n'), /一致しない/);

  const range = sample();
  range.answer.marks[0].lineTo = 99;
  assert.match(validateReport(range).errors.join('\n'), /行数 38 を超える/);

  const funnel = sample();
  funnel.findings[0].reason = '詳しくは note で。https://example.com';
  assert.match(validateReport(funnel).errors.join('\n'), /note・URL/);

  const dup = sample();
  dup.findings[1].no = 1;
  assert.match(validateReport(dup).errors.join('\n'), /重複/);

  const shape = sample();
  delete shape.verdict;
  assert.ok(validateReport(shape).errors.length > 0);
  assert.equal(validateReport(shape).report, null);
});

test('答案への印の位置: 枠の高さに対する割合になり、行 1 は 0%・行 38 の下端は 100%', () => {
  assert.deepEqual(overlayBox(LINES, FRAME, 1, 1), { top: 0, height: 20 / 760 });
  const all = overlayBox(LINES, FRAME, 1, 38);
  assert.equal(all.top, 0);
  assert.equal(all.height, 1);
  assert.throws(() => overlayBox(LINES, FRAME, 1, 39), RangeError);
});

test('HTML: 指摘の数・答案の印の数・設問の括弧が JSON と一致し、HTML の特殊文字は escape される', () => {
  const r = sample();
  r.findings[0].reason = '<b>x</b> & y';
  const html = renderHtml(r, CTX);
  assert.deepEqual(countRendered(html), { findings: 3, marks: 3 });
  assert.match(html, /設問1（18行）/);
  assert.match(html, /設問2（20行）/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt; &amp; y/);
  assert.doesNotMatch(html, /\{\{/);
  assert.deepEqual(inspectOutput({ report: r, html, pageTexts: ['a'], maxPages: 6 }), []);
});

test('HTML: 答案の文脈が無ければ印を出さず、印が足りなければ検査が落ちる', () => {
  const r = sample();
  const html = renderHtml(r, null);
  assert.equal(countRendered(html).marks, 0);
  assert.match(inspectOutput({ report: r, html, pageTexts: null }).join('\n'), /答案の印が 0 個/);
});

test('見出しの孤立: ページの最後の行が見出しだけなら検出し、本文が続けば通す', () => {
  const heads = ['優先して直したい箇所', '観点表'];
  assert.deepEqual(findOrphanHeadings(['課題\n本文です\n優先して直したい箇所\n'], heads), [{ page: 1, heading: '優先して直したい箇所' }]);
  assert.deepEqual(findOrphanHeadings(['課題\n優先して直したい箇所\n本文です\n', '観点表\n表の行'], heads), []);
  assert.deepEqual(findOrphanHeadings(['a\n\n\n'], heads), []);
  // 2 ページ目の末尾だけが孤立
  assert.equal(findOrphanHeadings(['x\n本文', 'y\n観点表'], heads)[0].page, 2);
});

test('出力の検査: ページ数の上限・PDF 本文の note を止める', () => {
  const r = sample();
  const html = renderHtml(r, CTX);
  assert.match(inspectOutput({ report: r, html, pageTexts: ['a', 'b', 'c'], maxPages: 2 }).join('\n'), /上限 2/);
  assert.match(inspectOutput({ report: r, html, pageTexts: ['note.com/x'], maxPages: 2 }).join('\n'), /note・URL/);
  assert.match(inspectOutput({ report: r, html, pageTexts: [], maxPages: 2 }).join('\n'), /ページ数が 0/);
});

test('CLI: 入力の誤りは exit 1・answer があるのに行の位置が無いと exit 1', async () => {
  assert.equal((await runBuild({ argv: [], quiet: true })).code, 1);
  const r = await runBuild({ argv: [FIXTURE, '--id', 'tensaku-test-noanswer', '--html-only'], quiet: true });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /--lines-json/);
});

const haveTools = !spawnSync("pdftotext", ["-v"]).error && existsSync(join(process.env.HOME || "", "Library/Caches/ms-playwright"));

test('CLI: 架空の答案画像から HTML と PDF を作り、検査を通る（chromium・poppler が無ければ飛ばす）', { skip: !haveTools && 'chromium または poppler が無い（PDF 化は未確認）' }, async () => {
  const W = 400;
  const H = 1100;
  const g = new Uint8Array(W * H).fill(255);
  for (let k = 0; k <= 38; k++) for (let x = 20; x < W - 20; x++) g[(200 + k * 20) * W + x] = 60;
  for (let x = 20; x < 200; x++) for (let y = 100; y < 130; y++) g[y * W + x] = 30; // 氏名欄ふうの塗り
  const dir = mkdtempSync(join(tmpdir(), 'tensaku-'));
  const id = `tensaku-test-${process.pid}`;
  const base = join(REPO_ROOT, '.tmp/coconala/talkrooms', id);
  try {
    const png = join(dir, 'in.png');
    await sharp(Buffer.from(g), { raw: { width: W, height: H, channels: 1 } }).png().toFile(png);
    assert.equal((await runAnswer({ argv: [png, '--id', id], quiet: true })).code, 0);
    const r = await runBuild({ argv: [FIXTURE, '--id', id, '--lines-json', join(base, 'answer/lines-1.json')], quiet: true });
    assert.equal(r.code, 0, r.stderr);
    assert.ok(existsSync(join(base, 'tensaku.pdf')));
    // 氏名欄ふうの塗りは枠の画像に入らない（行 1 の上端より上を切っている）
    assert.equal((await sharp(join(base, 'answer/frame-1.png')).metadata()).height, 760);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(base, { recursive: true, force: true });
  }
});
