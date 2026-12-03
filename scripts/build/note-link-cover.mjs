#!/usr/bin/env node
// note 記事の表紙（V5 の描画、または採用済みの Codex POP）から、サイトの NoteLink（variant="cover"）用の横長 webp を作る。
// 罠: 表紙の原本は Git 管理外（Drive vault）。手元に無ければ描画が vault から読む。note で表紙を差し替えたら、ここも作り直して commit する
//     （サイトは note.com のカバーや OGP を読まない＝note 側の変更に表示を左右させない・NoteLink README）。
//
// 使い方:
//   npm run note-link-cover -- --article <記事 dir（content/note 相対・完全一致）> --name <出力名>
//   → public/images/note-links/<出力名>.webp（960×503・表紙と同じ 1280:670）
//   MDX では <NoteLink variant="cover" imageSrc="/images/note-links/<出力名>.webp" … /> と書く。
import { join, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { loadNoteCoverInventory } from '../lib/note-cover-inventory.mjs';
import { renderNoteCharacterCover } from '../lib/note-character-cover.mjs';

const WIDTH = 960;
const HEIGHT = Math.round((WIDTH * 670) / 1280);

const args = parseCliArgs({ article: { type: 'string' }, name: { type: 'string' } });
if (!args.article || !/^[a-z0-9-]+$/.test(args.name || '')) {
  console.error('使い方: --article <content/note 相対の記事 dir> --name <英小文字・数字・ハイフンの出力名>');
  process.exit(1);
}

const inventory = await loadNoteCoverInventory(REPO_ROOT);
const target = inventory.targets.find((t) => t.kind === 'article' && dirname(t.source) === `content/note/${args.article}`);
if (!target) {
  console.error(`記事が見つからない: content/note/${args.article}`);
  process.exit(1);
}

const { buffer } = await renderNoteCharacterCover(REPO_ROOT, target.input);
const outDir = join(REPO_ROOT, 'public', 'images', 'note-links');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, `${args.name}.webp`);
await sharp(buffer).resize(WIDTH, HEIGHT, { fit: 'cover' }).webp({ quality: 82 }).toFile(out);
console.log(`[note-link-cover] ${target.source} → public/images/note-links/${args.name}.webp（${WIDTH}×${HEIGHT}）`);
