#!/usr/bin/env node
/** 台帳のリールと Muse 投稿キューを検査する。--media は手元の video.mp4 の解像度と尺も見る。 */
// npm run check-instagram-reels — 台帳のリール行のキャプション・状態と、Muse キューの二重投稿を検査（-- --media で手元の動画も）
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { loadRegistry } from '../lib/content-registry.mjs';
import { checkInstagramReels, checkMuseQueue } from '../lib/instagram-reel-check.mjs';
import { readJson } from '../lib/json-io.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const media = process.argv.includes('--media');
const QUEUE = 'content/sns/instagram/muse-queue';
const { publications } = loadRegistry(ROOT);
const result = checkInstagramReels(ROOT, publications, { media });
const posts = readdirSync(join(ROOT, QUEUE), { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith('_') && existsSync(join(ROOT, QUEUE, d.name, 'post.json')))
  .map((d) => ({ folder: d.name, post: readJson(ROOT, `${QUEUE}/${d.name}/post.json`) }));
const errors = [...result.errors, ...checkMuseQueue(posts, publications)];

console.log(`[check-instagram-reels] 台帳のリール ${result.reels} 件・Muse キュー ${posts.length} 件を検査 / 動画の実体: ${media ? `${result.mediaInspected} 本検査` : '未検査（--media）'}`);
if (errors.length) {
  for (const error of errors) console.error(`FAIL ${error}`);
  process.exit(1);
}
console.log('PASS');
