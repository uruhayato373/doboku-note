#!/usr/bin/env node
/** 台帳のリールと Muse 投稿キューを検査する。--media は手元の video.mp4 の解像度と尺も見る。 */
// npm run check-instagram-reels — 台帳のリール行のキャプション・状態と、Muse キューの二重投稿を検査（-- --media で手元の動画も）
import { loadRegistry } from '../lib/content-registry.mjs';
import { checkInstagramReels, checkMuseQueue, loadMusePosts } from '../lib/instagram-reel-check.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const media = process.argv.includes('--media');
const { publications } = loadRegistry(ROOT);
const result = checkInstagramReels(ROOT, publications, { media });
const posts = loadMusePosts(ROOT);
const errors = [...result.errors, ...checkMuseQueue(posts, publications)];

console.log(`[check-instagram-reels] 台帳のリール ${result.reels} 件・Muse キュー ${posts.length} 件（保管 ${posts.filter((p) => p.post.status === 'stock').length}・投稿待ち ${posts.filter((p) => p.post.status === 'queued').length}・投稿済み ${posts.filter((p) => p.post.status === 'posted').length}）を検査 / 動画の実体: ${media ? `${result.mediaInspected} 本検査` : '未検査（--media）'}`);
if (errors.length) {
  for (const error of errors) console.error(`FAIL ${error}`);
  process.exit(1);
}
console.log('PASS');
