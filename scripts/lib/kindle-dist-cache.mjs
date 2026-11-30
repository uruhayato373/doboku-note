/**
 * kindle-dist-cache.mjs — 手元の Kindle 配布物（scripts/kindle-dist）を「R2 の控えのキャッシュ」として扱う判定（依存ゼロ・純粋関数）。
 *
 * 正本は非公開 R2（manifest の kindle-dist group）。手元のファイルは、R2 と sha256 が一致するときだけ消してよい。
 * 読み手: scripts/checks/check-kindle-dist-r2.mjs（ずれの一覧）・scripts/local/disk-hygiene.mjs（毎日の掃除）。
 */

/** verifiedAt と手元の更新時刻の差がこれ以内なら、どちらが新しいか決めない。 */
export const AMBIGUOUS_MS = 60_000;

/**
 * 手元の 1 ファイルを R2 の控えと比べて分ける。
 * @param {{ localSha: string, localMtimeMs: number, entry?: { sha256?: string, verifiedAt?: string } }} p
 * @returns {'same' | 'local-newer' | 'r2-newer' | 'unknown' | 'not-offloaded'}
 */
export function classifyDistFile({ localSha, localMtimeMs, entry }) {
  if (!entry?.sha256) return 'not-offloaded';
  if (entry.sha256 === localSha) return 'same';
  const verified = Date.parse(entry.verifiedAt ?? '');
  if (!Number.isFinite(verified) || !Number.isFinite(localMtimeMs)) return 'unknown';
  if (Math.abs(localMtimeMs - verified) <= AMBIGUOUS_MS) return 'unknown';
  return localMtimeMs > verified ? 'local-newer' : 'r2-newer';
}

/**
 * 毎日の掃除で手元から消してよいか。R2 と同じ版か、R2 のほうが新しい（手元は古いキャッシュ）もので、
 * minAgeDays 以上触っていないものだけ。手元が新しい・向きが決まらない・R2 に無いものは消さない（手元にしか無い版を失う）。
 * @param {{ kind: string, localMtimeMs: number, nowMs: number, minAgeDays: number }} p
 */
export function canPruneDistFile({ kind, localMtimeMs, nowMs, minAgeDays }) {
  return (kind === 'same' || kind === 'r2-newer') && nowMs - localMtimeMs >= minAgeDays * 86_400_000;
}

/**
 * Kindle の作業ファイルのうち、maxAgeDays を過ぎたものを選ぶ（毎日の掃除）。
 * - .tmp の kindle-*（ビルドの作業フォルダ・ログ・候補の kindle-pop）と kdp-*（KDP のログ・画面の控え）
 * - ~/Downloads の kindle-*.epub / kindle-cover-*.jpg（KDP へ渡した写し）
 * .tmp/kindle-preview は選ばない（残っているのは R2 へ上げ損ねたページ画像の目録＝消すと失う）。
 * @param {{ where: 'tmp' | 'downloads', name: string, path: string, newestMtimeMs: number | null }[]} entries
 */
export function selectKindleWork(entries, { nowMs, maxAgeDays }) {
  const old = (e) => Number.isFinite(e.newestMtimeMs) && nowMs - e.newestMtimeMs >= maxAgeDays * 86_400_000;
  const match = (e) => (e.where === 'tmp'
    ? (/^kindle-/.test(e.name) && e.name !== 'kindle-preview') || /^kdp-/.test(e.name)
    : /^kindle-(cover-)?.+\.(epub|jpg)$/.test(e.name));
  return entries.filter((e) => match(e) && old(e));
}
