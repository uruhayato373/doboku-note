import { createHash } from 'node:crypto';
import matter from 'gray-matter';

const HEX64 = /^[0-9a-f]{64}$/;
export const PUBLISHED_KEYS = ['noteId', 'noteKey', 'noteUrl', 'publicId', 'publicUrl', 'publishedUrl', 'url'];
const MSG_STRUCT = '無料見本の管理対象ファイルの構成が想定と異なります。有料本文は非公開保管のため、公開前に確認してください。';
const MSG_BODY = '無料見本の本文が登録内容と一致しません。有料本文は非公開保管のため、見本部分のみを確認してください。';
const MSG_UNREG = '無料見本として未登録の previewOnly 原稿です。有料本文は非公開保管のため、登録してから扱ってください。';

const has = (v) => v !== undefined && v !== null && v !== '' && v !== false;

// 登録する本文ハッシュ（frontmatter を除いた本文を LF にそろえた sha256）。previewIssue と見本の生成が同じ計算を使う。
export function previewBodyHash(content) {
  return createHash('sha256').update(String(content).replace(/\r\n?/g, '\n'), 'utf8').digest('hex');
}

export function previewIssue(src, expectedHash) {
  const registered = expectedHash !== undefined;
  if (typeof src !== 'string') return registered ? MSG_STRUCT : null;
  if (!registered && !src.includes('previewOnly')) return null;
  if (registered && !(typeof expectedHash === 'string' && HEX64.test(expectedHash))) return MSG_STRUCT;
  if (!/^---\r?\n/.test(src)) return registered ? MSG_STRUCT : null;
  let fm;
  try {
    fm = matter(src, {});
  } catch {
    return MSG_STRUCT;
  }
  const d = fm.data ?? {};
  if (!registered) return d.previewOnly === true || d.previewOnly === 'true' ? MSG_UNREG : null;
  if (d.previewOnly !== true || d.publicationHold !== true || d.notePricing !== 'paid' || typeof d.paidBoundary !== 'string' || !d.paidBoundary.trim()) {
    return MSG_STRUCT;
  }
  if (d.noteStatus === 'published' || PUBLISHED_KEYS.some((k) => has(d[k]))) return MSG_STRUCT;
  return previewBodyHash(fm.content) === expectedHash ? null : MSG_BODY;
}

// 変更の際は無料部分だけをレビューし、LF にそろえた本文を再照合する。自動更新は行わない。
export const previewHashes = new Map([
  ['content/note/測量士補/手計算ドリル24/article.md', '9e5ff377db1b61b3aa831561300cf9841098f1f9ec9e2e172f0f933bd01d54b6'],
  ['content/note/測量士/午後記述-短文推敲10/article.md', 'c5d44c8ff3d10a184881b430948bd788c1e3be9cd6546c13c566f38d8f1400be'],
  ['content/note/舗装/舗装1級-経験記述の推敲8/article.md', '997b0a854599d78bf6e87126349f14ff852264fd414e697aed2481a4ec781000'],
  ['content/note/舗装/舗装2級-選択穴埋め演習40/article.md', '967e4fbd1e59b930061b158a7111d67e19a33bc02f00bdb0abb383089dbe71cb'],
]);
