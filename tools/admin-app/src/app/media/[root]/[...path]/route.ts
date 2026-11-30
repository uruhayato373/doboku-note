import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { repoPath } from '@/lib/repo-root';
import { servePlan } from '../../../../../../../scripts/lib/media-serve.mjs';
import { driveGroupFor, loadDriveConfig, loadDriveManifest, resolveVaultRoot, vaultAbsFor, vaultRelFor } from '../../../../../../../scripts/lib/drive-vault.mjs';
import { parseMediaPath } from '../../../../../../../scripts/lib/media-paths.mjs';
import { getVerifiedObjectCached, manifestEntryFor } from '../../../../../../../scripts/lib/r2-object.mjs';
import { readPreviewPage } from '../../../../../../../scripts/lib/kindle-preview-store.mjs';
import { DOCS_ROOT, NOTE_CONTENT_ROOT, SITE_CONTENT_ROOT, SNS_CONTENT_ROOT } from '../../../../../../../scripts/lib/repository-paths.mjs';

/**
 * /media/{posts|sns|note|kindle|kindlepreview|docs}/... → リポジトリ内ルートへの static serve。
 * tools/admin/lib/media.mjs の traversal ガード + MIME allowlist を移植。
 * cmedia（手元の素材）・vault（Drive の素材）は Range・HEAD に対応する（動画・音声のシーク用）。読み取り専用（GET・HEAD のみ）。
 * cmedia は手元に無ければ vault と同じに Drive のマウントから返す（毎日の掃除が Drive で確かめて手元から消すため）。
 * book（Drive の書籍の頁画像・切り出し図）は /media/book/<書籍ディレクトリ>/(pages|crops)/<file>。Drive の台帳に reference-book-page-image として載るものだけ（シリーズ企画の画像の確認用）。
 * kindle・kindlepreview は R2 が正本: 手元に無いか手元が R2 と大きさから違う（古いキャッシュ）ときは、非公開 R2 から読んで
 *   sha256 を確かめてメモリから返す（ディスクに書かない・R2 の URL は出さない）。
 * ローカル専用だが drive-by 読み出しを想定し許可ルート外は 403。
 */

export const dynamic = 'force-dynamic';

const MEDIA_ROOTS: Record<string, string> = {
  posts: resolve(SITE_CONTENT_ROOT),
  sns: resolve(SNS_CONTENT_ROOT),
  note: resolve(NOTE_CONTENT_ROOT),
  // Kindle 表紙（全冊 kindle-dist）。/content/kindle の表紙サムネ用。
  kindle: resolve(repoPath('scripts', 'kindle-dist')),
  // EPUB のページ画像（node scripts/build/render-kindle-preview.mjs の出力）。/content/kindle/<id> の目視確認用。
  kindlepreview: resolve(repoPath('.tmp', 'kindle-preview')),
  // ココナラの商品画像（承認済み POP 画像・Drive vault から取り戻したもの）。/content/ledger/coconala/<id> の確認用。
  coconala: resolve(repoPath('content', 'coconala', 'assets')),
  // コンテンツ台帳の素材（手元）。.tmp/media/{exam}/{work}/{channel}.{format}[.{variant}]/{role}.{sha8}.{ext}
  cmedia: resolve(repoPath('.tmp', 'media')),
  // docs/ 本文の画像（docs/design/images/*.png など）。markdown.ts が本文の相対画像を /media/docs/... へ書き換える。
  docs: resolve(DOCS_ROOT),
};

/** R2 を正本にする root と、manifest の論理パスの接頭辞。 */
const R2_BACKED: Record<string, string> = {
  kindle: 'scripts/kindle-dist/',
  kindlepreview: '.tmp/kindle-preview/',
};

async function serveFromR2(req: Request, logical: string, mime: string, withBody: boolean) {
  let buffer: Buffer;
  try {
    ({ buffer } = await getVerifiedObjectCached(logical));
  } catch {
    return text('502 R2 から読めなかった', 502);
  }
  return serveBuffer(req, buffer, mime, withBody);
}

function serveBuffer(req: Request, buffer: Buffer, mime: string, withBody: boolean) {
  const plan = servePlan({ size: buffer.length, expectedBytes: null, rangeHeader: req.headers.get('range'), mime });
  if (plan.status === 409) return text(plan.body, 409);
  const { status, headers, start, end } = plan;
  if (status === 416) return new Response(null, { status, headers });
  if (!withBody || buffer.length === 0) return new Response(null, { status, headers });
  return new Response(new Uint8Array(buffer.subarray(start, end + 1)), { status, headers });
}

/** Drive vault の素材（実体が手元に落ちているものだけ配信する）。マウント先は応答に出さない。 */
const VAULT_SUBDIR = '制作物/コンテンツ';

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.ass': 'text/plain; charset=utf-8',
  '.json': 'application/json',
};

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });

function safeRealpath(p: string): string | null {
  try { return realpathSync(p); } catch { return null; }
}

async function serve(req: Request, params: Promise<{ root: string; path: string[] }>, withBody: boolean) {
  const { root: requested, path: segs } = await params;

  let rel: string;
  try { rel = segs.map((s) => decodeURIComponent(s)).join('/'); } catch { return text('403 Forbidden', 403); }
  if (rel.split('/').some((s) => s === '..' || s === '.' || s === '')) return text('403 Forbidden', 403);

  // 手元の素材（cmedia）は毎日の掃除が Drive で確かめてから消す。手元に無ければ Drive の素材（vault）として返す
  const root = requested === 'cmedia' && !existsSync(join(MEDIA_ROOTS.cmedia, rel)) ? 'vault' : requested;

  let base: string | undefined;
  let expectedBytes: number | null = null;
  if (root === 'vault') {
    const parsed = parseMediaPath('.tmp/media/' + rel);
    if (!parsed) return text('403 Forbidden', 403);
    const vr = resolveVaultRoot();
    if (!vr.root) return text('404 Drive のマウントが無い', 404);
    const entry = loadDriveManifest().entries?.['.tmp/media/' + rel];
    if (!entry) return text('404 Not Found', 404);
    base = vaultAbsFor(vr.root, VAULT_SUBDIR);
    expectedBytes = Number(entry.bytes);
  } else if (root === 'book') {
    if (!/^[^/]+\/(?:pages|crops)\/[^/]+\.(?:png|jpe?g|webp)$/i.test(rel)) return text('403 Forbidden', 403);
    const key = `content/sources/books/${rel}`;
    const entry = loadDriveManifest().entries?.[key];
    if (!entry || entry.group !== 'reference-book-page-image') return text('404 Not Found', 404);
    const vr = resolveVaultRoot();
    if (!vr.root) return text('404 Drive のマウントが無い', 404);
    const cfg = loadDriveConfig();
    const group = driveGroupFor(key, cfg);
    if (!group) return text('404 Not Found', 404);
    const vaultRel = vaultRelFor(key, group);
    // 下の共通の検査（許可ルートの外へ出ない・MIME）に乗せるため、置き場の親を base、ファイル名を rel にする
    const abs = vaultAbsFor(vr.root, vaultRel);
    base = resolve(abs, '..');
    rel = abs.slice(base.length + 1);
    expectedBytes = Number(entry.bytes);
  } else {
    base = MEDIA_ROOTS[root];
  }
  if (!base) return text('403 Forbidden', 403);

  if (R2_BACKED[root]) {
    const mime = MIME[extname(rel).toLowerCase()];
    if (!mime) return text('403 Forbidden', 403);
    const logical = R2_BACKED[root] + rel;
    const entry = manifestEntryFor(logical) as { bytes: number } | null;
    const local = resolve(base, rel);
    const localFresh = existsSync(local) && (!entry || statSync(local).size === Number(entry.bytes));
    if (!localFresh) {
      if (entry) return serveFromR2(req, logical, mime, withBody);
      // ページ画像は台帳に載らず、冊ごとの目録（R2）が sha256 を持つ
      const page = root === 'kindlepreview' ? /^([^/]+)\/(p-\d+\.png)$/.exec(rel) : null;
      if (!page) return text('404 Not Found', 404);
      let buffer: Buffer | null;
      try { buffer = await readPreviewPage(page[1], page[2]); } catch { return text('502 R2 から読めなかった', 502); }
      if (!buffer) return text('404 Not Found', 404);
      return serveBuffer(req, buffer, mime, withBody);
    }
  }

  const baseReal = safeRealpath(base);
  if (!baseReal) return text('404 Not Found', 404);
  const joined = resolve(join(baseReal, rel));
  if (joined !== baseReal && !joined.startsWith(baseReal + sep)) return text('403 Forbidden', 403);
  const mime = MIME[extname(joined).toLowerCase()];
  if (!mime) return text('403 Forbidden', 403);
  if (!existsSync(joined)) return text('404 Not Found', 404);
  // シンボリックリンクで許可ルートの外へ出ていないか。
  const full = safeRealpath(joined);
  if (!full || (full !== baseReal && !full.startsWith(baseReal + sep))) return text('403 Forbidden', 403);
  const st = statSync(full);
  if (!st.isFile()) return text('404 Not Found', 404);
  const size = st.size;
  const plan = servePlan({ size, expectedBytes, rangeHeader: req.headers.get('range'), mime });
  if (plan.status === 409) return text(plan.body, 409);
  const { status, headers, start, end } = plan;
  if (status === 416) return new Response(null, { status, headers });

  if (!withBody || size === 0) return new Response(null, { status, headers });
  const nodeStream = createReadStream(full, { start, end });
  return new Response(Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>, { status, headers });
}

type Ctx = { params: Promise<{ root: string; path: string[] }> };

export async function GET(req: Request, { params }: Ctx) {
  return serve(req, params, true);
}

export async function HEAD(req: Request, { params }: Ctx) {
  return serve(req, params, false);
}
