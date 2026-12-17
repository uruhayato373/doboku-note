// 無料見本の往復（DN-1452）: 全文 → 見本の生成 → 添付 → 購入境界 → 再編集 → 取り違えと復旧を、架空の教材 1 件と一時ディレクトリで通す。
import './lib/isolate-git-env.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import matter from 'gray-matter';
import { buildPreview, scanPreviewLeaks } from '../scripts/lib/note-preview-build.mjs';
import { previewIssue } from '../scripts/lib/note-preview-guard.mjs';
import { boundaryVerdict, freeAttachmentNames, pdfAttachmentGate, readBoundarySeq } from '../scripts/lib/note-paid-boundary.mjs';
import { notePublishGaps } from '../scripts/lib/note-publication-state.mjs';
import { classifySync } from '../scripts/lib/note-sync-plan.mjs';
import { parseNoteArticle } from '../scripts/lib/note-frontmatter.mjs';

const BOUNDARY = '解答と解説';
const FREE = ['# 架空資格の計算ドリル', '', '**この記事でわかること**', '', '- 例題 1 問の解き方', '', '## 無料の例題', '', '例題 A: 架空の三角形の面積を求めなさい。', ''];
const PAID = ['## 解答と解説', '', '有料本文その一: 底辺と高さの掛け算を二で割って面積を出す。', '有料本文その二: 単位の換算を最後に確認すると取りこぼしが減る。', '', '## 付録', '', '付録の説明: 配布用の計算シートは別添のとおり。', ''];
const fm = (extra = []) => ['---', 'title: 架空資格の計算ドリル', 'notePricing: paid', 'price: 980', `paidBoundary: "${BOUNDARY}"`, 'cover:', '  title: 架空', ...extra, '---'].join('\n');
const full = (free = FREE, paid = PAID) => `${fm(['noteId: n0123456789ab', 'noteUrl: https://example.invalid/n/n0123456789ab', 'noteStatus: published'])}\n${[...free, ...paid].join('\n')}`;
const APPENDIX = { html: Buffer.from('<html>架空の配布シート</html>'), zip: Buffer.from([0x50, 0x4b, 3, 4, 1, 2, 3]), pdf: Buffer.from('%PDF-1.4 架空の答案') };
const appendices = Object.entries(APPENDIX).map(([ext, bytes]) => ({ name: `appendix.${ext}`, bytes }));
const rel = 'content/note/架空資格/計算ドリル/article.md';

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'note-preview-'));
  const publicPath = join(root, 'repo', rel);
  const privatePath = join(root, 'private', 'article.md');
  mkdirSync(join(root, 'repo', 'content/note/架空資格/計算ドリル'), { recursive: true });
  mkdirSync(join(root, 'private'), { recursive: true });
  return { root, publicPath, privatePath };
}

test('生成した見本は previewIssue を通り、公開・同期は止まる', () => {
  const { root, publicPath } = setup();
  try {
    const { text, hash } = buildPreview(full());
    const registry = new Map([[rel, hash]]);
    writeFileSync(publicPath, text);
    assert.equal(previewIssue(readFileSync(publicPath, 'utf8'), registry.get(rel)), null);
    const data = matter(text).data;
    assert.equal(data.previewOnly, true);
    assert.equal(data.publicationHold, true);
    for (const k of ['noteId', 'noteUrl', 'noteStatus']) assert.equal(k in data, false, `${k} が残っている`);
    const gaps = notePublishGaps(parseNoteArticle(publicPath), { hasHashtags: true, coverTarget: true });
    assert.match(gaps[0], /無料見本のみ/);
    const plan = classifySync({ publicationHold: String(data.publicationHold) === 'true', bodyReason: 'drift' });
    assert.equal(plan.status, 'blocked');
    assert.equal(plan.blocker, 'approval');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('境界見出しが 0 件・2 件、previewOnly 済みの入力は生成で投げる（本文はメッセージに出ない）', () => {
  assert.throws(() => buildPreview(full(FREE, ['有料本文だけで見出しが無い、十分に長い一行です。'])), (e) => !/有料本文/.test(e.message));
  assert.throws(() => buildPreview(full(FREE, [...PAID, '## 解答と解説（再掲）', ''])), /2 件/);
  assert.throws(() => buildPreview(buildPreview(full()).text), /previewOnly/);
});

test('見本に有料本文・境界見出し・付録は無く、混入を種類つきで検出する', () => {
  const src = full();
  const { text } = buildPreview(src);
  const clean = scanPreviewLeaks({ fullSrc: src, previewSrc: text, publicFiles: [{ name: 'sample.html', bytes: Buffer.from('<p>無料の例題だけ</p>') }], paidAppendices: appendices });
  assert.equal(clean.ok, true);
  assert.ok(clean.checkedLines > 0 && clean.checkedFiles === 1);
  // 境界がずれた見本（境界見出しごと残る）
  const shifted = scanPreviewLeaks({ fullSrc: src, previewSrc: text + '\n## 解答と解説\n', paidAppendices: appendices });
  assert.equal(shifted.boundaryHeadings, 1);
  assert.equal(shifted.ok, false);
  // 有料の 1 行だけの混入（空白・記号・全角半角が違っても拾う）
  const oneLine = scanPreviewLeaks({ fullSrc: src, previewSrc: text + '\n有料本文その二： 単位の換算を最後に確認すると取りこぼしが減る\n' });
  assert.equal(oneLine.paidLines, 1);
  assert.equal(oneLine.ok, false);
  // 付録のコピー（別名・種類別）
  const copied = scanPreviewLeaks({ fullSrc: src, previewSrc: text, paidAppendices: appendices, publicFiles: [{ name: '配布用.dat.zip', bytes: APPENDIX.zip }, { name: 'sheet.html', bytes: APPENDIX.html }, { name: 'ans.pdf', bytes: APPENDIX.pdf }, { name: 'other.zip', bytes: Buffer.from('別物') }] });
  assert.deepEqual(copied.appendixByType, { zip: 1, html: 1, pdf: 1 });
  assert.equal(copied.ok, false);
  assert.ok(!JSON.stringify(copied).includes('有料本文'));
});

test('検査対象が 0 件なら混入なしと言わず検査不成立にする', () => {
  const noPaid = full(FREE, ['## 解答と解説', '', '短い', '']);
  const r = scanPreviewLeaks({ fullSrc: noPaid, previewSrc: buildPreview(noPaid).text });
  assert.equal(r.inconclusive, true);
  assert.equal(r.ok, false);
  assert.equal(r.checkedLines, 0);
});

test('購入境界: ラインが境界見出しの直前なら合格、本文や見出しがラインより前なら不合格', () => {
  const line = { tag: 'P', text: 'このラインより先を有料にする' };
  const free = { tag: 'P', text: '無料の例題' };
  const head = { tag: 'H2', text: BOUNDARY };
  assert.equal(boundaryVerdict([free, line, head], BOUNDARY).boundaryBeforeExam, true);
  assert.equal(boundaryVerdict([free, line, { tag: 'P', text: '有料本文' }, head], BOUNDARY).boundaryBeforeExam, false);
  assert.equal(boundaryVerdict([head, free, line], BOUNDARY).boundaryBeforeExam, false);
  assert.equal(boundaryVerdict([free, head], BOUNDARY).boundaryBeforeExam, false);
});

test('有料の付録がラインより前にあれば止め、有料側にあるものと無料で配ると書いたものは通す（DN-1461）', () => {
  const file = { tag: 'FILE', text: '配布シート.pdf' };
  const free = { tag: 'P', text: '無料の本文' };
  const line = { tag: 'BUTTON', text: 'このラインより先を有料にする' };
  const head = { tag: 'H2', text: BOUNDARY };
  const leaked = boundaryVerdict([file, free, line, head], BOUNDARY);
  assert.equal(leaked.boundaryBeforeExam, false);
  assert.deepEqual(leaked.leakedFiles, ['配布シート.pdf']);
  assert.equal(boundaryVerdict([free, line, head, file], BOUNDARY).boundaryBeforeExam, true);
  const raw = '---\nfreeAttachments: "見本.pdf、配布シート.pdf"\n---\n';
  assert.equal(boundaryVerdict([file, free, line, head], BOUNDARY, { freeAttachments: freeAttachmentNames(raw) }).boundaryBeforeExam, true);
  assert.equal(boundaryVerdict([{ tag: 'FILE', text: '別の付録.pdf' }, line, head], BOUNDARY, { freeAttachments: freeAttachmentNames(raw) }).boundaryBeforeExam, false);
});

test('有料エリア画面の読み取り: 添付のカードを 1 件ずつ拾い、PDF へのリンクカードと入れ子は数えない（DN-1461）', () => {
  const el = (tagName, innerText, parent = null) => {
    const card = ['FIGURE', 'A'].includes(tagName);
    const node = { tagName, innerText, parentElement: parent, matches: () => card, closest: () => (card ? node : parent?.closest() ?? null) };
    return node;
  };
  const figure = el('FIGURE', '配布シート.pdf 1.2MB');
  const all = [el('H1', '題'), figure, el('A', '配布シート.pdf 1.2MB', figure), el('FIGURE', '出典 https://example.go.jp/a.pdf'),
    el('BUTTON', 'このラインより先を有料にする'), el('H2', BOUNDARY)];
  const saved = globalThis.document;
  globalThis.document = { querySelectorAll: () => all };
  try {
    const seq = readBoundarySeq();
    assert.deepEqual(seq.map((el) => el.tag), ['H1', 'FILE', 'BUTTON', 'H2']);
    assert.deepEqual(boundaryVerdict(seq, BOUNDARY).leakedFiles, ['配布シート.pdf']);
  } finally {
    globalThis.document = saved;
  }
});

test('添付: 必要数不足・数えられないは不合格', () => {
  assert.equal(pdfAttachmentGate({ pdfCount: 2, liveCount: 2 }).ok, true);
  assert.equal(pdfAttachmentGate({ pdfCount: 2, liveCount: 1 }).ok, false);
  assert.equal(pdfAttachmentGate({ pdfCount: 2, liveCount: null }).ok, false);
  assert.equal(pdfAttachmentGate({ pdfCount: 2, liveCount: Number.NaN }).ok, false);
});

test('再編集: 有料側だけなら見本は不変、無料側ならハッシュ不一致で止まり、作り直して登録すれば通る', () => {
  const base = buildPreview(full());
  const paidEdit = buildPreview(full(FREE, PAID.map((l) => l.replace('二で割って', '2 で割って'))));
  assert.equal(paidEdit.hash, base.hash);
  assert.equal(previewIssue(paidEdit.text, base.hash), null);
  const freeEdit = buildPreview(full(FREE.map((l) => l.replace('三角形', '四角形'))));
  assert.notEqual(freeEdit.hash, base.hash);
  assert.equal(typeof previewIssue(freeEdit.text, base.hash), 'string');
  assert.equal(previewIssue(freeEdit.text, freeEdit.hash), null);
});

test('取り違え: 見本の場所の全文も、全文の場所の見本も検出し、作り直しで復旧する', () => {
  const { root, publicPath, privatePath } = setup();
  try {
    const src = full();
    const { text, hash } = buildPreview(src);
    // 見本の場所に全文
    writeFileSync(publicPath, src);
    assert.equal(typeof previewIssue(readFileSync(publicPath, 'utf8'), hash), 'string');
    // 全文の場所に見本（previewOnly を持つ原稿が、登録なしで非公開側にある）
    writeFileSync(privatePath, text);
    assert.equal(typeof previewIssue(readFileSync(privatePath, 'utf8'), undefined), 'string');
    assert.equal(previewIssue(src, undefined), null);
    // 復旧: 正しい全文から見本を作り直すと元に戻る
    writeFileSync(privatePath, src);
    const rebuilt = buildPreview(readFileSync(privatePath, 'utf8'));
    writeFileSync(publicPath, rebuilt.text);
    assert.equal(rebuilt.hash, hash);
    assert.equal(previewIssue(readFileSync(publicPath, 'utf8'), hash), null);
    assert.equal(scanPreviewLeaks({ fullSrc: src, previewSrc: rebuilt.text, paidAppendices: appendices, publicFiles: [{ name: 'sample.html', bytes: Buffer.from('<p>無料の例題だけ</p>') }] }).ok, true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('見本から全文へは戻せない（見本を入力にすると投げる・有料行は見本に無い）', () => {
  const { text } = buildPreview(full());
  assert.throws(() => buildPreview(text));
  assert.doesNotMatch(text, /有料本文/);
});
