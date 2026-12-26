/**
 * SNS 原稿のサイト内リンクを、投稿の状態と一緒に集める（L1）。状態の正本はコンテンツ台帳 content/registry。
 * 同じ実体のファイル（リンクや親子の走査の重なり）は 1 回だけ読む。
 */
import { readFileSync, realpathSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { parseTweetBlocks } from './x-tweets-md.mjs';
import { listFiles } from './fs-walk.mjs';

const LINK_RE = /https:\/\/doboku-note\.com(\/[A-Za-z0-9_\/%.-]*)/g;
export const POST_STATES = ['公開中', '過去の予約', '予約（未公開）', '下書き', '非公開・停止', '台帳に無い', '投稿ではない'];

export function uniqueSourceFiles(files, realpath = realpathSync) {
  return [...new Map(files.map((f) => [realpath(f), f])).values()];
}

/** 台帳の 1 行の状態を区分にする */
export function publicationState(pub, now) {
  if (pub.status === 'published') return pub.platform?.privacy && pub.platform.privacy !== 'public' ? '非公開・停止' : '公開中';
  if (pub.status === 'scheduled') return pub.publishAt && Date.parse(pub.publishAt) <= now ? '過去の予約' : '予約（未公開）';
  return pub.status === 'stopped' ? '非公開・停止' : '下書き';
}

const linksIn = (text) => [...String(text ?? '').matchAll(LINK_RE)].map((m) => m[1].replace(/\/+$/, '') || '/');

/** 1 ファイルを投稿の単位に分ける。{ text, state } の配列 */
function units(rel, text, { pubs, now }) {
  const stateOf = (list) => (list.length ? publicationState(list[0], now) : '台帳に無い');
  const video = /^video-packs\/([^/]+)\/([^/]+)\/(youtube[^/]*)\.json$/.exec(rel);
  if (video) {
    const [, exam, slug, name] = video;
    if (name.includes('.history-')) return [{ text, state: '投稿ではない' }];
    const data = JSON.parse(text);
    if (data.publicationId) return [{ text, state: stateOf(pubs.filter((p) => p.id === data.publicationId)) }];
    const unit = (value, id) => ({ text: JSON.stringify(value ?? ''), state: stateOf(pubs.filter((p) => p.id === `${exam}/${slug}/${id}`)) });
    const { longform, shorts, ...rest } = data;
    return [
      unit(longform, 'youtube.longform'),
      ...Object.entries(shorts ?? {}).map(([i, s]) => unit(s, `youtube.short.${s?.key ?? i}`)),
      { text: JSON.stringify(rest), state: '投稿ではない' },
    ];
  }
  const tweets = /^x\/(.+)\/tweets\.md$/.exec(rel);
  if (tweets) {
    return parseTweetBlocks(text).map((b) => ({
      text: JSON.stringify(b),
      state: stateOf(pubs.filter((p) => p.legacyKey === `${tweets[1]}#${b.key}`)),
    }));
  }
  if (/^x\/campaigns\/.+\.json$/.test(rel)) {
    return (JSON.parse(text).posts ?? []).map((post) => ({
      text: JSON.stringify(post),
      state: Date.parse(`${post.date}T${post.time ?? '00:00'}:00+09:00`) <= now ? '過去の予約' : '予約（未公開）',
    }));
  }
  const ig = /^instagram\/(.+)\/[^/]+$/.exec(rel);
  if (ig && !rel.startsWith('instagram/_dev/') && !rel.endsWith('.md')) {
    // 投稿のフォルダは台帳の legacyKey。その下の carousel/ などはフォルダの投稿の状態を引く
    const parts = ig[1].split('/');
    const hit = pubs.filter((p) => p.channel === 'instagram' && parts.some((_, i) => p.legacyKey === parts.slice(0, i + 1).join('/')));
    return [{ text, state: stateOf(hit) }];
  }
  return [{ text, state: '投稿ではない' }];
}

/**
 * @param {string} dir content/sns
 * @param {{ publications?: any[], now?: number }} [options]
 * @returns {{ links: { path: string, source: string, state: string }[], files: number, sourceFiles: number }}
 */
export function collectSnsLinks(dir, { publications = [], now = Date.now() } = {}) {
  const files = uniqueSourceFiles(listFiles(dir, { ext: ['.md', '.json', '.txt', '.mdx'], followLinks: true }));
  const links = [];
  let sourceFiles = 0;
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    if (!linksIn(text).length) continue;
    sourceFiles += 1;
    const source = relative(dir, file).split(sep).join('/');
    for (const unit of units(source, text, { pubs: publications, now })) {
      for (const path of linksIn(unit.text)) links.push({ path, source, state: unit.state });
    }
  }
  return { links, files: files.length, sourceFiles };
}
