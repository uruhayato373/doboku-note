/**
 * kindle-stage.mjs — KDP へ渡す EPUB・表紙を、使う直前に ~/Downloads へ置き、終わったら消す（手元に残さない）。
 *
 * 正本は非公開 R2（manifest の kindle-dist）。置き方:
 *   - 手元の scripts/kindle-dist に R2 と同じ版（sha256 一致）があれば、それを写す
 *   - 手元に無いか、手元が R2 より古ければ、R2 から sha256 を確かめて直接取る
 *   - 手元が R2 より新しい（上げ忘れ）・向きが決まらないときは止める（R2 の古い版を KDP へ上げない）
 * 読み手: scripts/kindle/kdp-batch.mjs・scripts/kindle/kdp-publish.mjs
 */
import { copyFileSync, existsSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { sha256File } from './asset-storage.mjs';
import { KINDLE_DIST_DIR } from './kindle-catalog.mjs';
import { classifyDistFile } from './kindle-dist-cache.mjs';
import { fetchToFile, manifestEntryFor } from './r2-object.mjs';

/**
 * scripts/kindle-dist/<file> の今の版を dest へ置く。
 * @param {string} file 例: 'c-02-r07.epub'
 * @param {string} dest 絶対パス
 * @returns {Promise<{ from: 'local' | 'r2', sha256: string }>}
 */
export async function stageDistFile(file, dest, deps = {}) {
  const rel = `scripts/kindle-dist/${file}`;
  const entry = deps.entry !== undefined ? deps.entry : manifestEntryFor(rel);
  const local = join(deps.distDir ?? KINDLE_DIST_DIR, file);
  if (existsSync(local)) {
    const localSha = sha256File(local);
    const kind = classifyDistFile({ localSha, localMtimeMs: statSync(local).mtimeMs, entry });
    if (kind === 'same' || (kind === 'not-offloaded' && deps.allowNotOffloaded)) {
      copyFileSync(local, dest);
      return { from: 'local', sha256: localSha };
    }
    if (kind === 'local-newer' || kind === 'unknown' || kind === 'not-offloaded') {
      throw new Error(`${rel} は手元の版が R2 に上がっていない（${kind}）。先に npm run asset-offload -- --group kindle-dist --include-untracked --commit で上げる`);
    }
    // r2-newer: 手元は古いキャッシュ。R2 から取る
  }
  if (!entry) throw new Error(`${rel} が手元にも R2（manifest）にも無い。先に npm run sync-kindle-dist -- ${file.replace(/\.(epub|jpg)$/, '')} で作る`);
  await fetchToFile(rel, dest, deps);
  return { from: 'r2', sha256: entry.sha256 };
}

/** 置いた写しを消す（無ければ何もしない）。 */
export function unstage(paths) {
  for (const p of paths) rmSync(p, { force: true });
}
