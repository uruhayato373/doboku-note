import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { buildNotePopPrompt, notePopCropBox, notePopErrors, notePopFileName, notePopRatioOk, notePopTexts, setCoverPop } from '../scripts/lib/note-pop-cover.mjs';
import { renderNoteCharacterCover } from '../scripts/lib/note-character-cover.mjs';
import { buildArticleTarget, loadCoverSources } from '../scripts/lib/note-cover-inventory.mjs';
import { loadImageRules } from '../scripts/lib/image-rules.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

// note 記事の POP 見出し画像（Codex で文字まで描く・2026-12-03 運営者決定で note の表紙を Codex に統一）。

const input = (cover = {}) => ({
  cover: { leadIn: '1級土木｜合格体験記', headline: '先延ばしを抜けた話', hi: '24本', hiSuffix: 'から再構成', benefit: '始められない人の突破口', ...cover },
  title: 't', examKey: 'civil-1', palette: { band: '#1E73C8', authority: '総監' },
});

test('描く文字は原稿の cover: から取り、帯は badge か既定の「<肩書>が解説」', () => {
  assert.deepEqual(notePopTexts(input()).map((t) => t.text), ['1級土木｜合格体験記', '先延ばしを抜けた話', '24本 から再構成', '始められない人の突破口', '総監が解説']);
  assert.equal(notePopTexts(input({ badge: '体験記から再構成' })).at(-1).text, '体験記から再構成');
  assert.equal(notePopTexts(input({ badge: false })).some((t) => t.role === 'badge'), false);
  assert.doesNotMatch(buildNotePopPrompt(input({ badge: false }), loadImageRules(REPO_ROOT), 'x'), /左下の黄色の帯/);
});

test('価格・合格の保証の語、長すぎる文字、主見出しの欠けは Codex を呼ぶ前に止める', () => {
  assert.deepEqual(notePopErrors(input()), []);
  assert.match(notePopErrors(input({ benefit: '今だけ500円' })).join(), /価格/);
  assert.match(notePopErrors(input({ benefit: '必ず合格できる勉強法' })).join(), /保証/);
  assert.match(notePopErrors(input({ headline: 'あ'.repeat(25) })).join(), /24 字/);
  assert.match(notePopErrors({ ...input(), cover: {}, title: '' }).join(), /主見出し/);
});

test('指示文は設定の部品から組み、描く文字をすべて含み、差し込み残しが無い', () => {
  const prompt = buildNotePopPrompt(input(), loadImageRules(REPO_ROOT), '主色 #1E73C8 と濃色 #155293');
  for (const { text } of notePopTexts(input())) assert.ok(prompt.includes(`「${text}」`), text);
  assert.doesNotMatch(prompt, /\{\w+\}/);
  assert.match(prompt, /1\.91:1/);
  const noProof = buildNotePopPrompt(input({ hi: '', hiSuffix: '', benefit: '' }), loadImageRules(REPO_ROOT), 'x');
  assert.doesNotMatch(noProof, /赤い極太文字で強調/);
});

test('縦横比は 1280:670 から 2% 以内だけ通し、はみ出した側だけを中央で削る', () => {
  assert.ok(notePopRatioOk(1536, 804));
  assert.ok(notePopRatioOk(1280, 670));
  assert.ok(notePopRatioOk(1724, 912)); // 2026-12-03 に Codex が返した寸法（1.06% ずれ）
  assert.ok(!notePopRatioOk(1536, 1024));
  assert.ok(!notePopRatioOk(1672, 941));
  assert.deepEqual(notePopCropBox(1724, 912), { left: 0, top: 5, width: 1724, height: 902 });
  const wide = notePopCropBox(1760, 900);
  assert.equal(wide.height, 900);
  assert.ok(wide.left > 0 && wide.width < 1760);
});

test('採用画像の名前は記事のファイル名と中身の sha8 から決まる', () => {
  assert.equal(notePopFileName('article.md', 'abcdef0123456789'), 'cover-pop.abcdef01.png');
  assert.equal(notePopFileName('article-free.md', 'abcdef0123456789'), 'cover-pop-free.abcdef01.png');
});

test('cover: ブロックに pop: を足し・置き換え、ほかの行と改行コードは変えない', () => {
  const raw = '---\ntitle: x\ncover:\n  variant: crop-safe-v4\n  headline: "見出し"\ndraft: true\n---\n本文\ncover:\n';
  const once = setCoverPop(raw, 'cover-pop.abcdef01.png');
  assert.equal(once, '---\ntitle: x\ncover:\n  variant: crop-safe-v4\n  headline: "見出し"\n  pop: cover-pop.abcdef01.png\ndraft: true\n---\n本文\ncover:\n');
  assert.equal(setCoverPop(once, 'cover-pop.12345678.png'), once.replace('abcdef01', '12345678'));
  const crlf = setCoverPop(raw.replace(/\n/g, '\r\n'), 'cover-pop.abcdef01.png');
  assert.equal(crlf, once.replace(/\n/g, '\r\n'));
  assert.throws(() => setCoverPop('---\ntitle: x\n---\n', 'cover-pop.abcdef01.png'), /cover: ブロック/);
  assert.throws(() => setCoverPop(raw, '../x.png'), /形が違う/);
});

test('対象一覧: cover.pop がある記事だけ popPath を入力に足す（無い記事の入力は変えない）', () => {
  const sources = loadCoverSources(REPO_ROOT);
  const abs = join(REPO_ROOT, 'content/note/1級・2級土木/1級土木/テスト記事/article.md');
  const base = '---\ntitle: t\ncover:\n  leadIn: "1級土木"\n  headline: "見出し"\n';
  const plain = buildArticleTarget(REPO_ROOT, abs, sources, `${base}---\n本文\n`);
  assert.equal('popPath' in plain.input, false);
  const pop = buildArticleTarget(REPO_ROOT, abs, sources, `${base}  pop: cover-pop.abcdef01.png\n---\n本文\n`);
  assert.equal(pop.input.popPath, 'content/note/1級・2級土木/1級土木/テスト記事/img/cover-pop.abcdef01.png');
});

test('描画: cover.pop があれば採用画像を 1280×670 にして返し、縦横比が外れていれば止める', async () => {
  const root = mkdtempSync(join(tmpdir(), 'note-pop-'));
  try {
    mkdirSync(join(root, 'a/img'), { recursive: true });
    await sharp({ create: { width: 1724, height: 912, channels: 3, background: '#ff0000' } }).png().toFile(join(root, 'a/img/cover-pop.abcdef01.png'));
    await sharp({ create: { width: 1536, height: 1024, channels: 3, background: '#ff0000' } }).png().toFile(join(root, 'a/img/cover-pop.12345678.png'));
    const sha256 = createHash('sha256').update(readFileSync(join(root, 'a/img/cover-pop.abcdef01.png'))).digest('hex');
    const proof = { file: 'img/cover-pop.abcdef01.png', helmet: { text: 'doboku-note', sha256 } };
    writeFileSync(join(root, 'a/pop-image.json'), JSON.stringify({ covers: { 'article.md': proof } }));
    const out = await renderNoteCharacterCover(root, { ...input({ pop: 'cover-pop.abcdef01.png' }), popPath: 'a/img/cover-pop.abcdef01.png' });
    const meta = await sharp(out.buffer).metadata();
    proof.helmet.sha256 = 'old';
    writeFileSync(join(root, 'a/pop-image.json'), JSON.stringify({ covers: { 'article.md': proof } }));
    await assert.rejects(renderNoteCharacterCover(root, { ...input({ pop: 'cover-pop.abcdef01.png' }), popPath: 'a/img/cover-pop.abcdef01.png' }), /印字検査/);
    assert.deepEqual([meta.width, meta.height, out.pose], [1280, 670, 'pop']);
    await assert.rejects(renderNoteCharacterCover(root, { ...input({ pop: 'cover-pop.12345678.png' }), popPath: 'a/img/cover-pop.12345678.png' }), /縦横比/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
