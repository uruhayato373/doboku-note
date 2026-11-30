/**
 * r2-object.mjs — manifest に載った R2 の 1 件を、sha256 を確かめて読む共通部品（手元に残さない読み方）。
 *
 * - getVerifiedObject(relPath): メモリに読む（管理画面が表紙・ページ画像をディスクに書かずに返す）
 * - fetchToFile(relPath, dest): 一時ファイルに取って検証してから dest へ rename（KDP へ渡す ~/Downloads の写しなど）
 * どちらも bytes と sha256 が manifest と一致しなければ投げる（壊れた版・差し替え途中の版を使わない）。
 * 非公開バケットの URL は作らない・出さない（config/asset-storage.json の方針）。
 * asset-hydrate は cache と配置の都合で自前の取得を持つ。1 件をその場で読む用途はここを使う。
 */
import { createHash } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { MANIFEST_PATH, hasR2Credentials, loadConfig, loadEnvLocal, loadManifest, makeS3 } from './asset-storage.mjs';
import { downloadVerified } from './verified-download.mjs';

const TIMEOUT_MS = 120_000;
let clientPromise = null;

/** 既定の取得（実 R2）。テストは deps.getBody を差し替える。 */
async function defaultGetBody(bucketName, key) {
  if (!clientPromise) {
    loadEnvLocal();
    if (!hasR2Credentials()) throw new Error('r2-object: R2 の認証情報が無い（.env.local の CLOUDFLARE_R2_*）');
    clientPromise = makeS3();
  }
  const s3 = await clientPromise;
  const { GetObjectCommand } = await import('@aws-sdk/client-s3');
  const got = await s3.send(new GetObjectCommand({ Bucket: bucketName, Key: key }), { abortSignal: AbortSignal.timeout(TIMEOUT_MS) });
  return got.Body;
}

let manifestCache = { mtimeMs: -1, entries: {} };

/** manifest の行（更新時刻が変わるまで読み直さない。管理画面が 1 画面で何百回も引くため）。 */
export function manifestEntriesCached() {
  let mtimeMs = 0;
  try { mtimeMs = statSync(MANIFEST_PATH).mtimeMs; } catch { return {}; }
  if (mtimeMs !== manifestCache.mtimeMs) manifestCache = { mtimeMs, entries: loadManifest().entries };
  return manifestCache.entries;
}

/**
 * リポジトリ相対パスから manifest の行を引く。無ければ null。
 * @param {string} relPath 例: 'scripts/kindle-dist/c-02-r07.jpg'
 */
export function manifestEntryFor(relPath, entries = manifestEntriesCached()) {
  return entries[relPath] ?? null;
}

function resolveTarget(relPath, deps) {
  const entry = deps.entry ?? manifestEntryFor(relPath, deps.entries);
  if (!entry) throw new Error(`r2-object: manifest に無い（${relPath}）`);
  const bucketName = (deps.config ?? loadConfig()).buckets?.[entry.bucket]?.name;
  if (!bucketName) throw new Error(`r2-object: bucket "${entry.bucket}" が設定に無い（${relPath}）`);
  return { entry, bucketName };
}

/** SDK の Body（transformToByteArray を持つ）・Node のストリーム・Buffer を Buffer にする。 */
async function toBuffer(body) {
  if (Buffer.isBuffer(body)) return body;
  if (typeof body?.transformToByteArray === 'function') return Buffer.from(await body.transformToByteArray());
  const chunks = [];
  for await (const c of body) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
}

/**
 * R2 の 1 件をメモリに読み、bytes と sha256 を確かめて返す。
 * @param {string} relPath
 * @param {{ entries?: object, entry?: object, config?: object, getBody?: (bucket: string, key: string) => Promise<any> }} [deps]
 * @returns {Promise<{ buffer: Buffer, entry: object }>}
 */
export async function getVerifiedObject(relPath, deps = {}) {
  const { entry, bucketName } = resolveTarget(relPath, deps);
  const body = await (deps.getBody ?? defaultGetBody)(bucketName, entry.r2Key);
  const buffer = await toBuffer(body);
  if (buffer.length !== entry.bytes) throw new Error(`r2-object: bytes が manifest と違う（${relPath}）`);
  if (createHash('sha256').update(buffer).digest('hex') !== entry.sha256) throw new Error(`r2-object: sha256 が manifest と違う（${relPath}）`);
  return { buffer, entry };
}

const memo = new Map(); // relPath → { sha256, buffer }（挿入順＝古い順。使ったら末尾へ）
let memoBytes = 0;

/**
 * getVerifiedObject のメモリキャッシュ版（管理画面用・ディスクに書かない）。合計が maxBytes を超えたら古いものから捨てる。
 * manifest の sha256 が変わったら（R2 の版が変わったら）読み直す。
 */
export async function getVerifiedObjectCached(relPath, { maxBytes = 64 * 1048576, ...deps } = {}) {
  const entry = deps.entry ?? manifestEntryFor(relPath, deps.entries);
  const hit = memo.get(relPath);
  if (hit && entry && hit.sha256 === entry.sha256) {
    memo.delete(relPath); memo.set(relPath, hit);
    return { buffer: hit.buffer, entry };
  }
  const got = await getVerifiedObject(relPath, { ...deps, entry: entry ?? undefined });
  if (hit) { memo.delete(relPath); memoBytes -= hit.buffer.length; }
  if (got.buffer.length <= maxBytes) {
    memo.set(relPath, { sha256: got.entry.sha256, buffer: got.buffer });
    memoBytes += got.buffer.length;
    for (const [k, v] of memo) {
      if (memoBytes <= maxBytes) break;
      memo.delete(k); memoBytes -= v.buffer.length;
    }
  }
  return got;
}

/** テスト用: メモリキャッシュを空にする。 */
export function clearObjectMemo() { memo.clear(); memoBytes = 0; }

/**
 * R2 の 1 件を dest へ取る。一時ファイルで検証してから rename する（途中で落ちても dest に壊れた版を置かない）。
 * @param {string} relPath
 * @param {string} dest 絶対パス
 */
export async function fetchToFile(relPath, dest, deps = {}) {
  const { entry, bucketName } = resolveTarget(relPath, deps);
  mkdirSync(dirname(dest), { recursive: true });
  const tmp = `${dest}.${process.pid}.r2-tmp`;
  try {
    const body = await (deps.getBody ?? defaultGetBody)(bucketName, entry.r2Key);
    await downloadVerified(body, tmp, entry);
    renameSync(tmp, dest);
  } catch (error) {
    rmSync(tmp, { force: true });
    throw error;
  }
  return entry;
}
