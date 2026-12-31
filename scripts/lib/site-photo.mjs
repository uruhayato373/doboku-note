/**
 * ページ別の写真（site-photo.webp・1200×630）の所在と版。OGP の背景（ogp-create の photo-scrim）と
 * OGP の srcHash（写真を作り直したら OGP も古いと検出する）が使う。正本は config/site-thumbnails.json。
 * 写真の無いページと章には、審査済みの写真から選んだ共通写真を敷く（config/ogp/settings.json の sharedPhotos・DN-1576）。
 * 版はサイト内サムネイルと同じ `version`（同じ Codex の出力から 2 枚を切るので、両方を指す）。
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { datasetPath } from './datasets.mjs';
import { REPO_ROOT } from './repository-paths.mjs';
import { loadManifest, requireLocalAsset } from './asset-storage.mjs';

let cache = null;
const config = () => (cache ??= JSON.parse(readFileSync(join(REPO_ROOT, datasetPath('config.site-thumbnails')), 'utf8')));

/** category（資格の slug）と記事のディレクトリ名から、写真の版を返す。写真がまだ無いページは null */
export function pagePhotoVersion(category, localSlug) {
  return config().pages?.[category]?.[localSlug]?.version ?? null;
}

/** 写真のリポジトリ相対パス（手元に無いことがある。R2 の site-photos 群から asset-hydrate で取り戻す） */
export function pagePhotoPath(category, localSlug) {
  return `content/site/${category}/${localSlug}/${config().photoFile}`;
}

let manifest = null;
/**
 * OGP の背景に使える写真の版。版が台帳にあり、実体が手元か R2（退避台帳 manifest.json）にあるときだけ返す。
 * ogp-create（photo-scrim か mono-tag かの選択）と update-ogp-srchash（srcHash の入力）が同じ判定を使う。
 */
export function availablePhotoVersion(category, localSlug) {
  const version = pagePhotoVersion(category, localSlug);
  if (!version) return null;
  const rel = pagePhotoPath(category, localSlug);
  if (existsSync(join(REPO_ROOT, rel))) return version;
  manifest ??= loadManifest();
  return manifest.entries?.[rel] ? version : null;
}

let ogpSettings = null;
const sharedPhotos = () => (ogpSettings ??= JSON.parse(readFileSync(join(REPO_ROOT, datasetPath('config.ogp-settings')), 'utf8'))).sharedPhotos;

/**
 * 共通写真の候補（<資格>/<記事> の並び）。byTag は上から順に、words（記事はタグ、章は章名と編名）のどれかに match の語が
 * 含まれる最初の組。記事のタグは完全一致、章は部分一致で比べる（partial）。
 */
export function sharedPhotoPool(category, words = [], { partial = false, config: cfg = sharedPhotos() } = {}) {
  const set = cfg.categories[category];
  if (!set) return cfg.default;
  const hit = (set.byTag ?? []).find(({ match }) => match.some((m) => words.some((w) => (partial ? w.includes(m) : w === m))));
  return hit?.photos ?? set.photos;
}

/** <資格>/<記事> の写真を { path, version } にする。使える写真が無ければ止める（共通写真の指定の誤りを黙って通さない） */
export function photoOfPage(ref) {
  const [category, localSlug] = ref.split('/');
  const version = availablePhotoVersion(category, localSlug);
  if (!version) throw new Error(`共通写真に使えない（写真の版か実体が無い）: ${ref}`);
  return { path: pagePhotoPath(category, localSlug), version: `${ref}@${version}` };
}

/** key（記事・章のスラッグ）から、共通写真を 1 枚決める。同じ key はいつも同じ写真になる */
export function sharedPhotoFor(category, key, words, options) {
  const pool = sharedPhotoPool(category, words, options);
  return photoOfPage(pool[createHash('sha256').update(key).digest().readUInt32BE(0) % pool.length]);
}

/**
 * 記事の OGP の背景に敷く写真。自分の写真があればそれ、無ければ共通写真。
 * 版は srcHash の入力になる（自分の写真の版は従来と同じ値なので、写真のある記事は作り直しにならない）。
 */
export function ogpPhotoFor(category, localSlug, tags = []) {
  const version = availablePhotoVersion(category, localSlug);
  if (version) return { path: pagePhotoPath(category, localSlug), version };
  return sharedPhotoFor(category, localSlug, tags ?? []);
}

/** 写真を satori に渡す JPEG の data URL にする（satori は webp を読めない）。手元に無ければ requireLocalAsset が止める */
export async function photoDataUrl(rel) {
  const abs = requireLocalAsset(rel);
  if (!abs) throw new Error(`写真が手元にも退避台帳にも無い: ${rel}`);
  const { default: sharp } = await import('sharp');
  const jpeg = await sharp(abs).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 86 }).toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
}
