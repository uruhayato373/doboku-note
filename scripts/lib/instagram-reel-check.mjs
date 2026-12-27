/**
 * instagram-reel-check.mjs — これから・すでに出すリールと Muse 投稿キューの検査。
 *
 * 対象は公開台帳（content/registry/publications/instagram）のリールの行と muse-queue の post.json。
 * 旧 video-pack のリール 224 本は 2026-11-01 に撤去したので対象にしない（それを期待する検査は常に赤になる）。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { readJson } from './json-io.mjs';

const PROFILE_CTA = 'プロフィールのリンク';
/** 台帳でまだ投稿していない（＝キューに置いてよい）状態。scheduled・published をキューに置くと二重投稿になる */
const QUEUEABLE = new Set(['draft', 'qa_passed', 'approved', 'rendered', 'failed']);

export function probeVideo(path) {
  const result = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-show_entries', 'format=duration', '-of', 'json', path], { encoding: 'utf8' });
  if (result.status !== 0) return null;
  const json = JSON.parse(result.stdout);
  const video = json.streams?.find((s) => s.codec_type === 'video');
  return { width: video?.width, height: video?.height, duration: Number(json.format?.duration) };
}

/** @returns {{errors:string[], reels:number, mediaInspected:number}} */
export function checkInstagramReels(root, publications, { media = false, probe = probeVideo } = {}) {
  const errors = [];
  const rows = publications.filter((p) => p.channel === 'instagram' && p.format === 'reel' && p.status !== 'stopped');
  const captions = new Map();
  const ids = new Set();
  let mediaInspected = 0;
  for (const row of rows) {
    const fail = (message) => errors.push(`${row.id}: ${message}`);
    if (ids.has(row.id)) fail('公開 ID が重複');
    ids.add(row.id);
    const path = join(root, row.copy ?? '');
    if (!row.copy || !existsSync(path)) { fail('キャプションのファイルが無い'); continue; }
    const caption = readFileSync(path, 'utf8').trim();
    if (!caption) fail('キャプションが空');
    if (/https?:\/\//.test(caption)) fail('キャプションに URL がある（押せないのでプロフィールのリンクへ案内する）');
    if ([...caption].length > 2200) fail('キャプションが 2,200 字を超える');
    if ((caption.match(/#[^\s#]+/gu) ?? []).length > 5) fail('ハッシュタグが 6 個以上');
    if (!caption.includes(PROFILE_CTA)) fail(`「${PROFILE_CTA}」の案内が無い`);
    if (captions.has(caption)) fail(`${captions.get(caption)} と同じキャプション`);
    else captions.set(caption, row.id);
    if (row.status === 'published' && !row.platform?.url) fail('公開済みなのに公開 URL が無い');
    if (row.status === 'scheduled' && !row.publishAt) fail('予約済みなのに予約日時が無い');
    if (!media) continue;
    const video = join(dirname(path), 'video.mp4');
    if (!existsSync(video)) { fail('video.mp4 が手元に無い'); continue; }
    mediaInspected += 1;
    const info = probe(video);
    if (!info) { fail('video.mp4 を読めない'); continue; }
    if (info.width !== 1080 || info.height !== 1920) fail(`解像度が 1080×1920 でない: ${info.width}×${info.height}`);
    if (!(info.duration >= 25 && info.duration <= 60)) fail(`尺が 25〜60 秒の外: ${info.duration}`);
  }
  if (!rows.length) errors.push('検査対象のリールが台帳に 1 件も無い（検査不成立）');
  return { errors, reels: rows.length, mediaInspected };
}

export const MUSE_QUEUE_DIR = 'content/sns/instagram/muse-queue';

/** muse-queue の post.json を全部読む（`_` で始まる作りかけのフォルダは読まない）。[{ folder, post }] */
export function loadMusePosts(root) {
  return readdirSync(join(root, MUSE_QUEUE_DIR), { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('_') && existsSync(join(root, MUSE_QUEUE_DIR, d.name, 'post.json')))
    .map((d) => ({ folder: d.name, post: readJson(root, `${MUSE_QUEUE_DIR}/${d.name}/post.json`) }))
    .sort((a, b) => a.folder.localeCompare(b.folder));
}

/**
 * posts は [{ folder, post }]。二重投稿になる置き方と、証拠の無い投稿済みを止める。
 * status は stock（完成して保管中・日時なし・Muse は拾わない）→ queued（出すと決めて日時を付けた・Muse の投稿待ち）→ posted。
 * 作るのは stock まで。日時を付けて queued にするのは予約の作業（.claude/knowledge/reference/make-and-schedule.md）
 */
export function checkMuseQueue(posts, publications) {
  const errors = [];
  const queued = new Map();
  for (const { folder, post } of posts) {
    const fail = (message) => errors.push(`muse-queue/${folder}: ${message}`);
    if (post.status === 'posted') {
      if (!post.posted?.at || !post.posted?.permalink) fail('posted なのに日時か permalink が無い');
      continue;
    }
    if (!['stock', 'queued'].includes(post.status)) { fail(`status が stock・queued・posted でない: ${post.status}`); continue; }
    if (post.posted) fail(`${post.status} なのに posted の記録がある`);
    if (post.status === 'stock' && post.plannedAt) fail('stock なのに plannedAt がある（日時を付けるのは予約の作業。付けたら queued にする）');
    if (post.status === 'stock' && !post.media?.files?.length) fail('stock なのに素材が無い（作りかけは _ で始まるフォルダに置く）');
    if (post.status === 'queued' && !post.plannedAt) fail('queued なのに plannedAt が無い');
    if (!post.registryId) continue;
    if (queued.has(post.registryId)) fail(`同じ公開 ID を ${queued.get(post.registryId)} も待っている`);
    queued.set(post.registryId, folder);
    const row = publications.find((p) => p.id === post.registryId);
    if (!row) fail(`台帳に行が無い: ${post.registryId}`);
    else if (!QUEUEABLE.has(row.status)) fail(`台帳が ${row.status} の作品を${post.status === 'stock' ? '保管' : '投稿待ち'}にしている（二重投稿になる）`);
  }
  return errors;
}
