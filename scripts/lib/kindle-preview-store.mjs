/**
 * kindle-preview-store.mjs — Kindle のページ画像を非公開 R2 に置く・引く（手元に残さない）。
 *
 * 置き方: ページの PNG は kindle/preview/<id>/p-NNN.png に直接上げ、目録 .tmp/kindle-preview/<id>/manifest.json に
 * 各ページの sha256・bytes を書く。台帳（.claude/state/assets/manifest.json）に載せるのは目録 1 件だけ
 * （group kindle-preview・asset-offload が上げる）。ページを台帳に載せると 1 冊で約 80 件ずつ台帳が膨らむため。
 * 引き方: 目録を台帳の sha256 で確かめて読み、ページは目録の sha256 で確かめて読む（getVerifiedObject）。
 * 書き手: scripts/build/render-kindle-preview.mjs。読み手: 管理画面の /media/kindlepreview（route.ts）と lib/kindle.ts。
 */
import { createHash } from 'node:crypto';
import { getVerifiedObject, getVerifiedObjectCached, manifestEntryFor } from './r2-object.mjs';
import { hasR2Credentials, loadConfig, loadEnvLocal, makeS3 } from './asset-storage.mjs';

export const PREVIEW_BUCKET = 'private';
export const previewKey = (id, file) => `kindle/preview/${id}/${file}`;
export const previewManifestRel = (id) => `.tmp/kindle-preview/${id}/manifest.json`;

/** ページ画像を R2 へ上げ、読み直して sha256 を確かめる。失敗は投げる。 */
export async function putPreviewPage(id, file, buffer, deps = {}) {
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const bucketName = (deps.config ?? loadConfig()).buckets[PREVIEW_BUCKET].name;
  const key = previewKey(id, file);
  if (deps.putBody) await deps.putBody(bucketName, key, buffer);
  else {
    loadEnvLocal();
    if (!hasR2Credentials()) throw new Error('kindle-preview-store: R2 の認証情報が無い');
    const s3 = deps.s3 ?? await makeS3();
    const { PutObjectCommand } = await import('@aws-sdk/client-s3');
    await s3.send(new PutObjectCommand({ Bucket: bucketName, Key: key, Body: buffer, ContentType: 'image/png' }));
  }
  const entry = { bucket: PREVIEW_BUCKET, r2Key: key, sha256, bytes: buffer.length };
  await getVerifiedObject(key, { ...deps, entry });
  return { file, sha256, bytes: buffer.length };
}

/** 目録（R2 の版）を読む。台帳に無ければ null。 */
export async function readPreviewManifestFromR2(id, deps = {}) {
  const rel = previewManifestRel(id);
  if (!(deps.entries ? deps.entries[rel] : manifestEntryFor(rel))) return null;
  const { buffer } = await getVerifiedObjectCached(rel, deps);
  return JSON.parse(buffer.toString('utf8'));
}

/**
 * ページ 1 枚を R2 から読む（目録の sha256 で確かめる・メモリキャッシュ）。目録に無いページは null。
 * 目録が sha256 を持たない（旧形式）ページは読まない。
 */
export async function readPreviewPage(id, file, deps = {}) {
  const manifest = await readPreviewManifestFromR2(id, deps);
  const page = manifest?.pages?.find((p) => p.file === file);
  if (!page?.sha256) return null;
  const entry = { bucket: PREVIEW_BUCKET, r2Key: previewKey(id, file), sha256: page.sha256, bytes: page.bytes };
  const { buffer } = await getVerifiedObjectCached(`${previewManifestRel(id).replace(/manifest\.json$/, '')}${file}`, { ...deps, entry });
  return buffer;
}
