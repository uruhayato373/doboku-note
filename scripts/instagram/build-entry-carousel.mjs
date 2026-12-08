#!/usr/bin/env node
/**
 * 「資格の入口」型①・⑤の原稿JSONから6枚のSVG/PNGと投稿用captionを生成する。
 * Usage: node scripts/instagram/build-entry-carousel.mjs --input <pack>/slides.json [--out <pack>] [--reel <storyboard.json>]
 * layout=pop は短縮コピー用。--reel は同じPOP原稿を無音・テキスト登場アニメ付きで動画化する。
 * 読み手は制作担当者。全テキストの実描画境界・行数を検査し、不合格なら出力前にexit 1。
 * 改行は原稿の配列で指定（自動縮小なし）。日本語システムフォントが必要。
 * PNGはGit除外の再生成物。台帳登録・転送・投稿・git操作は行わない。
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { spawnSync } from 'node:child_process';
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
const popTheme = readJson(DESIGN_TOKENS_ROOT, 'note-cover-tokens.json').exams['civil-1'];
const font = 'Hiragino Sans, Noto Sans CJK JP, Noto Sans JP, sans-serif';
const CTA = 'プロフィールのリンク→資格の入口';
const types = {
  '1': ['疑問', '関係する仕事', '資格と役割', '変わらないこと', '自分への質問', '無料ガイド'],
  '5': ['着手の迷い', '確認対象', '確認方法', '時間の棚卸し', '今週の一歩', '無料ガイド'],
};
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const svg = (body, height = canvas.height) => `<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${height}" viewBox="0 0 ${canvas.width} ${height}">${body}</svg>\n`;
const rect = (x, y, w, h, fill, radius = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}"/>`;

function requiredText(value, where) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${where}: 空のテキスト`);
  if (/[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u20E3]/u.test(value)) throw new Error(`${where}: 絵文字は禁止`);
  if (/[\u0000-\u0008\u000B-\u001F\uFFFD]/u.test(value)) throw new Error(`${where}: 不正な文字`);
}

function validatePack(pack) {
  if (pack.layout && !['default', 'pop'].includes(pack.layout)) throw new Error('layout は default または pop');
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
    if (pack.layout === 'pop') {
      const bodyLines = [1, 2, 4, 2, 2, 3][i];
      if (slide.title.length !== 2 || slide.body.length !== bodyLines || slide.note.length > [2, 3, 2, 3, 1, 1][i]) throw new Error(`slide ${i + 1}: POPの行数が不正`);
    }
  }
  if (pack.layout === 'pop' && pack.type !== '1') throw new Error('POPは型1のみ対応');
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

// POPも既存の文字境界検査を使う。図形・人物は自作図＋承認済み透過素材のみ。
function renderPopSlide(pack, slide, index, character, { reel = false, progress = 1 } = {}) {
  const boxes = [];
  const height = reel ? 1920 : 1350;
  const offset = reel ? 180 : 0;
  const white = colors.surface.page;
  const ink = popTheme.accent;
  const yellow = '#FFC53D'; // 承認キャラクターのブランド色（character-asset-policy）。
  const dark = [0, 5].includes(index);
  const fg = dark ? white : ink;
  const w = reel ? 824 : 936;
  const t = (id, lines, x, y, width, h, size, max = lines.length, fill = fg) =>
    textBox(boxes, `${index + 1}.${id}`, lines, x, y + offset, width, h, size, max, fill);
  const r = (x, y, width, h, fill, radius = 24) => rect(x, y + offset, width, h, fill, radius);
  const image = (x, y, width, h) => `<image x="${x}" y="${y + offset}" width="${width}" height="${h}" preserveAspectRatio="xMidYMax meet" href="data:image/png;base64,${character.buffer.toString('base64')}"/>`;
  const bg = [rect(0, 0, 1080, height, dark ? popTheme.deep : white),
    `<path d="M780 0H1080V${height}H1020L260 ${height}H0Z" fill="${popTheme.base}" opacity="${dark ? '.7' : '.07'}"/>`,
    `<circle cx="1050" cy="${height - 100}" r="290" fill="${yellow}" opacity=".16"/>`,
    ...Array.from({ length: 7 }, (_, i) => `<circle cx="${930 + (i % 3) * 40}" cy="${160 + Math.floor(i / 3) * 40}" r="6" fill="${dark ? white : popTheme.base}" opacity=".3"/>`)];
  const parts = [
    r(64, 60, 360, 62, dark ? yellow : ink, 31),
    t('section', ['資格の入口 / W1'], 88, 68, 320, 46, 32, 1, dark ? ink : white),
    ...(!reel ? [t('page', [`${index + 1} / 6`], 908, 74, 100, 48, 30)] : []),
  ];
  if (index === 0) {
    parts.push(t('body', slide.body, 64, 180, w, 70, 44, 1));
    parts.push(t('title', slide.title, 64, 280, w, 330, reel ? 112 : 124, 2, white));
    parts.push(r(64, 650, 470, 200, yellow));
    parts.push(t('note', slide.note, 88, 676, 420, 160, 48, 2, ink));
    parts.push(`<circle cx="${reel ? 730 : 780}" cy="${850 + offset}" r="${reel ? 190 : 210}" fill="${white}"/>`);
    parts.push(image(reel ? 510 : 600, 640, 380, 430));
  } else if (index === 1) {
    parts.push(t('title', slide.title, 64, 190, w, 240, 82, 2));
    parts.push(r(64, 490, w, 300, ink));
    parts.push(t('amount', [slide.body[0]], 88, 520, w - 48, 130, 94, 1, yellow));
    parts.push(t('result', [slide.body[1]], 88, 675, w - 48, 82, 58, 1, white));
    parts.push(t('note', slide.note, 64, 856, w, 180, 36, 3));
  } else if (index === 2) {
    parts.push(t('title', slide.title, 64, 190, w, 220, 78, 2));
    for (let j = 0; j < 2; j++) {
      const y = 475 + j * 230;
      parts.push(r(64, y, w, 196, j ? yellow : brand.tint));
      parts.push(t(`qualification${j}`, [slide.body[j * 2]], 88, y + 20, w - 48, 56, 38, 1, ink));
      parts.push(t(`role${j}`, [slide.body[j * 2 + 1]], 88, y + 88, w - 48, 92, 66, 1, ink));
    }
    parts.push(t('note', slide.note, 64, 954, w, 92, 36, 2));
  } else if (index === 3) {
    parts.push(t('title', slide.title, 64, 190, w, 220, 82, 2));
    slide.body.forEach((line, j) => {
      const y = 480 + j * 182;
      parts.push(r(64, y, w, 146, j ? brand.tint : yellow));
      parts.push(`<path d="M91 ${y + 68 + offset}l19 21 36-45" fill="none" stroke="${ink}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`);
      parts.push(t(`check${j}`, [line], 166, y + 36, w - 128, 88, 56, 1, ink));
    });
    parts.push(t('note', slide.note, 64, 884, w, 174, 36, 3));
  } else if (index === 4) {
    parts.push(r(64, 200, w, 160, brand.tint));
    parts.push(t('now', [slide.title[0]], 106, 234, w - 84, 108, 80, 1, ink));
    parts.push(`<path d="M${reel ? 465 : 520} ${398 + offset}v80m-30-28 30 30 30-30" fill="none" stroke="${popTheme.base}" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`);
    parts.push(r(64, 516, w, 160, yellow));
    parts.push(t('next', [slide.title[1]], 106, 550, w - 84, 108, 80, 1, ink));
    parts.push(t('body', slide.body, 64, 744, w, 180, 58, 2));
    parts.push(t('note', slide.note, 64, 964, w, 68, 40, 1));
  } else {
    parts.push(t('title', slide.title, 64, 180, w, 300, 108, 2));
    parts.push(`<path d="M${reel ? 790 : 900} ${520 + offset}h60v110l-30-24-30 24Z" fill="${yellow}"/>`);
    parts.push(r(64, 680, w, 268, yellow));
    parts.push(t('body', slide.body, 88, 708, w - 48, 224, 48, 3, ink));
    parts.push(t('note', slide.note, 64, 988, w, 58, 36, 1));
  }
  const sourceIds = slide.sources ?? [slide.source];
  const source = sourceIds.map((id) => pack.sources.find((s) => s.id === id));
  if (source.some((s) => !s)) throw new Error('POP出典IDが不正');
  const footer = [t('source', source.map((s) => `${s.kind === 'guide' ? '詳しくは' : '出典'}：${s.label}`), 64, 1100, w, 84, 26, 2),
    t('date', [`原稿確認 ${pack.checkedAt}`], 64, 1192, w, 42, 26, 1),
    t('handle', [`@${IG_HANDLE}`], 64, 1270, w, 48, 30, 1)];
  // 0.4秒だけ36px→0pxを移動。冒頭の問いは最初のフレームから全て見える。
  const dx = reel ? 36 * (1 - progress) ** 3 : 0;
  const footerIds = new Set(['source', 'date', 'handle'].map((id) => `${index + 1}.${id}`));
  const movedBoxes = boxes.map((box) => footerIds.has(box.id) ? box : {
    ...box, x: box.x + dx, source: `<g transform="translate(${dx} 0)">${box.source}</g>`,
  });
  return { source: svg(`${bg.join('')}<g transform="translate(${dx} 0)">${parts.join('')}</g>${footer.join('')}`, height), boxes: movedBoxes, height };
}

function checkText(slides) {
  const boxes = slides.flatMap((s) => s.boxes.map((box) => ({ ...box, canvasHeight: s.height ?? canvas.height })));
  const failures = [];
  let checked = 0;
  let lineCount = 0;
  for (const box of boxes) {
    checked++;
    lineCount += box.lines.length;
    if (box.lines.length > box.maxLines || box.lines.some((s) => /[\r\n\t]/u.test(s))) failures.push(`${box.id}: 行数超過・行内改行 (${box.lines.length}/${box.maxLines})`);
    const b = new Resvg(svg(box.source, 1920)).getBBox();
    if (!b || !Number.isFinite(b.width) || b.width <= 0 || b.height <= 0) {
      failures.push(`${box.id}: 文字を描画できず検査不成立（フォントを確認）`);
    } else if (b.x < box.x || b.y < box.y || b.x + b.width > box.x + box.width || b.y + b.height > box.y + box.height || b.x < 0 || b.y < 0 || b.x + b.width > canvas.width || b.y + b.height > box.canvasHeight) {
      failures.push(`${box.id}: はみ出し (描画 ${b.width.toFixed(1)}×${b.height.toFixed(1)} / 枠 ${box.width}×${box.height})`);
    }
  }
  console.log(`テキスト検査: 対象 ${boxes.length} / 検査 ${checked} / 行 ${lineCount} / 不合格 ${failures.length}`);
  if (!checked || failures.length) throw new Error(failures.join('\n') || '検査対象0件');
}

export async function buildEntryCarousel(input, output = dirname(input), { reelPath } = {}) {
  const pack = readJson(dirname(input), basename(input));
  validatePack(pack);
  const character = await renderCharacterFrame(REPO_ROOT, { pose: pack.coverPose ?? 'thinking', frame: 'bust', width: pack.layout === 'pop' ? 408 : 320 });
  const render = pack.layout === 'pop' ? renderPopSlide : renderSlide;
  const slides = pack.slides.map((s, i) => render(pack, s, i, character));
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
  if (reelPath) await buildPopReel(pack, character, reelPath, output);
}

async function buildPopReel(pack, character, storyboardPath, output) {
  if (pack.layout !== 'pop') throw new Error('リールはlayout=popが必要');
  const board = readJson(dirname(storyboardPath), basename(storyboardPath));
  if (!Array.isArray(board.scenes) || !board.scenes.length) throw new Error('リール場面0件');
  const duration = board.scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  if (!Number.isFinite(duration) || duration < 15 || duration > 30) throw new Error('リールは15〜30秒');
  for (const scene of board.scenes) {
    if (!Number.isInteger(scene.slide) || !pack.slides[scene.slide] || !Number.isInteger(scene.seconds) || scene.seconds < 2) throw new Error('リール場面の番号・秒数が不正');
  }
  const slides = board.scenes.map((scene) => renderPopSlide(pack, pack.slides[scene.slide], scene.slide, character, { reel: true }));
  // 単調な水平移動なので開始・終了の両端で枠とキャンバス内を検査する。
  checkText([...slides, ...board.scenes.map((scene) => renderPopSlide(pack, pack.slides[scene.slide], scene.slide, character, { reel: true, progress: 0 }))]);
  const cache = join(REPO_ROOT, '.tmp/entry-pop', pack.campaign);
  const dir = join(output, 'reel');
  mkdirSync(cache, { recursive: true });
  mkdirSync(dir, { recursive: true });
  const sequence = [];
  const quote = (path) => path.replaceAll("'", "'\\''");
  for (const [i, scene] of board.scenes.entries()) {
    for (let frame = 0; frame <= 12; frame++) {
      const path = join(cache, `${i}-${String(frame).padStart(2, '0')}.png`);
      const image = renderPopSlide(pack, pack.slides[scene.slide], scene.slide, character, { reel: true, progress: frame / 12 });
      writeFileSync(path, svgToPng(image.source, { width: 1080 }));
      sequence.push(`file '${quote(path)}'\noption framerate 30\nduration ${frame === 12 ? scene.seconds - 0.4 : 1 / 30}`);
    }
  }
  const list = join(cache, 'frames.ffconcat');
  // concatの最後にも画像を置き、最後のduration（CTAの静止時間）を確定する。
  const last = join(cache, `${board.scenes.length - 1}-12.png`);
  writeFileSync(list, `ffconcat version 1.0\n${sequence.join('\n')}\nfile '${quote(last)}'\noption framerate 30\n`);
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list,
    '-vf', 'fps=30,tpad=stop_mode=clone:stop_duration=1', '-t', String(duration), '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', join(dir, 'reel.mp4')], { encoding: 'utf8', timeout: 180000 });
  if (result.error || result.status !== 0) throw new Error(result.error?.message ?? result.stderr);
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', join(dir, 'reel.mp4')], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) throw new Error('ffprobe検査不成立');
  const actual = JSON.parse(probe.stdout);
  if (Math.abs(Number(actual.format.duration) - duration) > 0.05 || actual.streams.length !== 1 || actual.streams[0].codec_type !== 'video' || actual.streams[0].width !== 1080 || actual.streams[0].height !== 1920) throw new Error('リールの実尺・寸法・無音検査に不合格');
  console.log(`無音リール: 場面 ${slides.length}/${slides.length}・${duration}秒・1080×1920・30fps`);
}

if (isCliEntry(import.meta.url)) {
  const args = parseCliArgs({ input: { type: 'string' }, out: { type: 'string' }, reel: { type: 'string' } });
  try {
    if (!args.input) throw new Error('Usage: node scripts/instagram/build-entry-carousel.mjs --input <pack>/slides.json [--out <pack>]');
    const input = resolve(REPO_ROOT, args.input);
    await buildEntryCarousel(input, args.out ? resolve(REPO_ROOT, args.out) : dirname(input), { reelPath: args.reel ? resolve(REPO_ROOT, args.reel) : undefined });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
