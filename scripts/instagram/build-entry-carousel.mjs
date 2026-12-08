#!/usr/bin/env node
/**
 * 「資格の入口」型①・⑤の原稿JSONから6枚のSVG/PNGと投稿用captionを生成する。
 * Usage: node scripts/instagram/build-entry-carousel.mjs --input <pack>/slides.json [--out <pack>]
 * 読み手は制作担当者。全テキストの実描画境界・行数を検査し、不合格なら出力前にexit 1。
 * 改行は原稿の配列で指定（自動縮小なし）。日本語システムフォントが必要。
 * PNGはGit除外の再生成物。台帳登録・転送・投稿・git操作は行わない。
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { REPO_ROOT, DESIGN_TOKENS_ROOT } from '../lib/repository-paths.mjs';
import { readJson } from '../lib/json-io.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { IG_HANDLE } from '../lib/site-identity.mjs';
import { buildUtmUrl } from '../lib/utm-builder.mjs';
import { renderCharacterFrame } from '../lib/character-framing.mjs';
import { svgToPng } from '../sns/lib/svg-to-png.mjs';

const tokens = readJson(DESIGN_TOKENS_ROOT, 'instagram-carousel-tokens.json');
const { colors, canvas } = tokens;
const brand = colors.brand.presets[colors.brand.active];
const font = 'Hiragino Sans, Noto Sans CJK JP, Noto Sans JP, sans-serif';
const CTA = 'プロフィールのリンク→資格の入口';
const types = {
  '1': ['疑問', '関係する仕事', '資格と役割', '変わらないこと', '自分への質問', '無料ガイド'],
  '5': ['着手の迷い', '確認対象', '確認方法', '時間の棚卸し', '今週の一歩', '無料ガイド'],
};
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">${body}</svg>\n`;
const rect = (x, y, w, h, fill, radius = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}"/>`;

function requiredText(value, where) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${where}: 空のテキスト`);
  if (/[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u20E3]/u.test(value)) throw new Error(`${where}: 絵文字は禁止`);
  if (/[\u0000-\u0008\u000B-\u001F\uFFFD]/u.test(value)) throw new Error(`${where}: 不正な文字`);
}

function validatePack(pack) {
  if (typeof pack.type !== 'string' || !Object.hasOwn(types, pack.type)) throw new Error('type は "1" または "5"');
  if (!Array.isArray(pack.slides) || pack.slides.length !== 6) throw new Error('slides は6枚必要');
  requiredText(pack.caption, 'caption');
  if (pack.caption.includes(CTA) || /https?:\/\//u.test(pack.caption)) throw new Error('captionは本文のみ（CTAは自動付与、URLはstory-link.txtへ）');
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(pack.checkedAt)) throw new Error('checkedAt は原稿を確認した YYYY-MM-DD');
  if (!/^ig-entry-w0[1-6]$/u.test(pack.campaign)) throw new Error('campaign は ig-entry-w01〜w06');
  const target = new URL(pack.guideUrl);
  if (target.protocol !== 'https:' || !target.pathname.startsWith('/exam/civil-construction-1/guide/')) throw new Error('guideUrl は1級土木の無料ガイドURL');
  if (!Array.isArray(pack.sources) || !pack.sources.length) throw new Error('sources が必要');
  const ids = new Set();
  for (const source of pack.sources) {
    for (const key of ['id', 'name', 'label', 'path', 'section']) requiredText(source[key], `sources.${key}`);
    if (ids.has(source.id)) throw new Error(`出典IDの重複: ${source.id}`);
    ids.add(source.id);
  }
  for (const [i, slide] of pack.slides.entries()) {
    for (const key of ['title', 'body', 'note']) {
      if (!Array.isArray(slide[key]) || !slide[key].length) throw new Error(`slide ${i + 1}.${key}: 行の配列が必要`);
      for (const line of slide[key]) requiredText(line, `slide ${i + 1}.${key}`);
    }
    if (!ids.has(slide.source)) throw new Error(`slide ${i + 1}: 出典IDが不正`);
  }
}

// 描画する全<text>は必ずここを通す。文字数近似ではなく、PNGと同じresvgで境界を取る。
function textBox(boxes, id, lines, x, y, width, height, size, maxLines, fill = colors.ink.strong) {
  const leading = size * 1.4;
  const source = lines.map((line, i) => `<text x="${x + 2}" y="${y + size + i * leading}" font-family="${font}" font-weight="700" font-size="${size}" fill="${fill}" xml:space="preserve">${esc(line)}</text>`).join('\n');
  boxes.push({ id, lines, x, y, width, height, maxLines, source });
  return source;
}

function renderSlide(pack, slide, index, character) {
  const boxes = [];
  const t = (id, lines, x, y, w, h, size, max, fill) => textBox(boxes, `${index + 1}.${id}`, lines, x, y, w, h, size, max, fill);
  const cover = index === 0;
  const guide = index === 5;
  const source = pack.sources.find((s) => s.id === slide.source);
  const parts = [
    rect(0, 0, 1080, 1350, colors.surface.page),
    rect(0, 0, 1080, 24, brand.primary),
    rect(80, 80, 8, 48, brand.primary, 4),
    t('section', [types[pack.type][index]], 110, 78, 720, 58, 36, 1, brand.deep),
    t('page', [`${index + 1} / 6`], 904, 82, 100, 48, 30, 1, brand.deep),
    t('title', slide.title, 80, 200, 920, 310, 72, 3),
    rect(80, 544, 128, 8, brand.primary),
  ];
  if (pack.type === '5' && !cover && !guide) {
    // 型⑤は手を動かす項目を縦の手順線でつなぐ。
    parts.push(rect(80, 610, 8, 274, brand.line, 4));
    parts.push(t('body', slide.body, 116, 600, 880, 280, 44, 4, colors.ink.body));
  } else {
    parts.push(t('body', slide.body, 80, 600, cover ? 550 : 920, 280, 44, 4, colors.ink.body));
  }
  if (cover) {
    parts.push(`<image x="680" y="590" width="320" height="310" preserveAspectRatio="xMidYMax meet" href="data:image/png;base64,${character.buffer.toString('base64')}"/>`);
  }
  parts.push(rect(80, 928, 920, 162, brand.tint, 16));
  parts.push(t('note', slide.note, 104, 946, 868, guide ? 62 : 124, 38, guide ? 1 : 2, brand.deep));
  if (guide) parts.push(t('cta', [CTA], 104, 1010, 868, 58, 44, 1, brand.deep));
  parts.push(t('source', [`${source.kind === 'guide' ? '詳しくは' : '出典'}：${source.label}`, `原稿確認 ${pack.checkedAt}`], 80, 1116, 920, 90, 28, 2, colors.ink.body));
  parts.push(rect(0, 1240, 1080, 110, brand.tint));
  parts.push(t('handle', [`@${IG_HANDLE}`], 80, 1270, 650, 46, 30, 1, brand.deep));
  parts.push(t('footer', ['資格の入口'], 820, 1270, 180, 46, 30, 1, brand.deep));
  return { source: svg(parts.join('\n')), boxes };
}

function checkText(slides) {
  const boxes = slides.flatMap((s) => s.boxes);
  const failures = [];
  let checked = 0;
  let lineCount = 0;
  for (const box of boxes) {
    checked++;
    lineCount += box.lines.length;
    if (box.lines.length > box.maxLines || box.lines.some((s) => /[\r\n\t]/u.test(s))) failures.push(`${box.id}: 行数超過・行内改行 (${box.lines.length}/${box.maxLines})`);
    const b = new Resvg(svg(box.source)).getBBox();
    if (!b || !Number.isFinite(b.width) || b.width <= 0 || b.height <= 0) {
      failures.push(`${box.id}: 文字を描画できず検査不成立（フォントを確認）`);
    } else if (b.x < box.x || b.y < box.y || b.x + b.width > box.x + box.width || b.y + b.height > box.y + box.height) {
      failures.push(`${box.id}: はみ出し (描画 ${b.width.toFixed(1)}×${b.height.toFixed(1)} / 枠 ${box.width}×${box.height})`);
    }
  }
  console.log(`テキスト検査: 対象 ${boxes.length} / 検査 ${checked} / 行 ${lineCount} / 不合格 ${failures.length}`);
  if (!checked || failures.length) throw new Error(failures.join('\n') || '検査対象0件');
}

export async function buildEntryCarousel(input, output = dirname(input)) {
  const pack = readJson(dirname(input), basename(input));
  validatePack(pack);
  const character = await renderCharacterFrame(REPO_ROOT, { pose: pack.coverPose ?? 'thinking', frame: 'bust', width: 320 });
  const slides = pack.slides.map((s, i) => renderSlide(pack, s, i, character));
  checkText(slides);
  const references = [
    ['出典', pack.sources.filter((s) => s.kind !== 'guide')],
    ['詳しくは（無料ガイド）', pack.sources.filter((s) => s.kind === 'guide')],
  ].filter(([, sources]) => sources.length).map(([heading, sources]) => `${heading}\n${sources.map((s) => `・${s.name}`).join('\n')}`).join('\n\n');
  const caption = `${pack.caption.trim()}\n\n${CTA}\n\n${references}\n原稿確認：${pack.checkedAt}\n`;
  if ([...caption].length > 2200) throw new Error('caption が2200文字を超過');
  const dir = join(output, 'carousel', 'img');
  const names = slides.map((_, i) => `${String(i).padStart(2, '0')}-${i === 0 ? 'cover' : i === 5 ? 'guide' : 'slide'}`);
  // 投稿器は全PNGを読む。旧ファイルが混ざった場合は削除せず明示的に止める。
  const extras = existsSync(dir) ? readdirSync(dir).filter((name) => /\.png$/iu.test(name) && !names.includes(name.slice(0, -4))) : [];
  if (extras.length) throw new Error(`出力先に余分なPNG: ${extras.join(', ')}`);
  const pngs = slides.map((s) => svgToPng(s.source, { width: canvas.width }));
  mkdirSync(dir, { recursive: true });
  for (const [i, slide] of slides.entries()) {
    writeFileSync(join(dir, `${names[i]}.svg`), slide.source);
    writeFileSync(join(dir, `${names[i]}.png`), pngs[i]);
  }
  writeFileSync(join(output, 'carousel', 'caption.txt'), caption);
  const story = buildUtmUrl(pack.guideUrl, { channel: 'instagram', format: 'story', campaign: pack.campaign, content: pack.campaign.replace('ig-entry-', 'story-') });
  writeFileSync(join(output, 'story-link.txt'), `${story}\n`);
  console.log(`型${pack.type}: SVG 6/6・PNG 6/6 (1080×1350)、caption.txt生成: ${output}`);
}

if (isCliEntry(import.meta.url)) {
  const args = parseCliArgs({ input: { type: 'string' }, out: { type: 'string' } });
  try {
    if (!args.input) throw new Error('Usage: node scripts/instagram/build-entry-carousel.mjs --input <pack>/slides.json [--out <pack>]');
    const input = resolve(REPO_ROOT, args.input);
    await buildEntryCarousel(input, args.out ? resolve(REPO_ROOT, args.out) : dirname(input));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
