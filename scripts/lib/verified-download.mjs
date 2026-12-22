import { open, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export async function downloadVerified(body, path, entry) {
  const hash = createHash('sha256'); let bytes = 0;
  let owned = false;
  const guard = new Transform({ transform(chunk, encoding, callback) {
    bytes += chunk.length;
    if (bytes > entry.bytes) return callback(new Error('Remote object exceeds manifest bytes'));
    hash.update(chunk); callback(null, chunk);
  } });
  try {
    const file = await open(path, 'wx');
    owned = true;
    const output = file.createWriteStream();
    await pipeline(body, guard, output);
    if (bytes !== entry.bytes || hash.digest('hex') !== entry.sha256) throw new Error('Remote bytes/hash mismatch');
  } catch (error) { if (owned) await rm(path, { force: true }); throw error; }
}

/**
 * 非公開バケットで同じキーを上書きする前に、上書きされる版を残しておくキー。
 * 台帳がまだ古い版を指すブランチ（develop・他の PR）は、asset-hydrate がここから取り戻す（DN-0998: 上げ直しで無関係な CI が落ちた）。
 */
export const replacedVersionKey = (r2Key, sha256) => `_replaced/${sha256}/${r2Key}`;

/**
 * 1 件を R2 から取る。いまの版が台帳の sha256 と違えば、上書き前に残した版を取る。
 * どちらも fetchVerified が台帳の bytes・sha256 と照合するので、別の版を正しい名前で置くことはない。
 */
export async function fetchEntryVersion(entry, fetchVerified) {
  try {
    await fetchVerified(entry.r2Key);
    return 'current';
  } catch (current) {
    if (entry.bucket === 'public' || !/^Remote /u.test(current?.message ?? '')) throw current;
    try { await fetchVerified(replacedVersionKey(entry.r2Key, entry.sha256)); } catch { throw current; }
    return 'replaced';
  }
}
