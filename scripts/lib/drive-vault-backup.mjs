/**
 * drive-vault-backup.mjs — 手元にしか無い素材を見つけて「保存する・待つ・人に見せる」を決める共通部品。
 * 読み手: scripts/storage/drive-vault-backup.mjs（毎日の自動保存）・scripts/local/disk-hygiene.mjs（消す前の確認）。
 *
 * 背景（2026-12-28）: 保存は人が手で回すだけだったので、動画の素材 3,089 件と Instagram の 127 件が Drive に無いまま残っていた。
 * git worktree remove は ignore 済みのファイルがあっても拒否しないので、掃除が唯一の実体を消しうる。
 */
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { DRIVE_MANIFEST_PATH, driveGroupFor, driftDirection, toVaultRel } from './drive-vault.mjs';
import { DRIVE_TRASH_REL, parseDriveTrash, trashIndex } from './drive-trash.mjs';
import { REPO_ROOT } from './repository-paths.mjs';

/** Drive へ置く素材がある根。ここの外に一致する group を足したら tests/drive-vault-backup.test.mjs が止める */
export const DRIVE_SCAN_ROOTS = ['content/', '.tmp/', 'scripts/kindle-dist/', 'scripts/kindle-published/', '.claude/', '.local/archive/', 'generated_images/'];

/** 書き込みの途中かもしれないので待つ時間 */
export const SETTLE_MS = 30 * 60_000;

export const MANIFEST_REPO_PATH = toVaultRel(relative(REPO_ROOT, DRIVE_MANIFEST_PATH));

export const git = (args, { cwd = REPO_ROOT, ...rest } = {}) =>
  execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd, encoding: 'utf-8', maxBuffer: 512 * 1024 * 1024, ...rest });

/** checkout の中で、active な Drive group に一致するファイル */
export function listDriveFiles(root, cfg) {
  const tracked = git(['ls-files', '--', ...DRIVE_SCAN_ROOTS], { cwd: root }).split('\n');
  const others = git(['ls-files', '--others', '--', ...DRIVE_SCAN_ROOTS], { cwd: root }).split('\n');
  const out = [];
  for (const raw of new Set([...tracked, ...others])) {
    if (!raw) continue;
    const group = driveGroupFor(raw, cfg, { includePending: false });
    if (!group) continue;
    const abs = join(root, raw);
    let stat;
    try { stat = statSync(abs); } catch { continue; } // 追跡中だが手元に無い・列挙の後に消えた
    out.push({ rel: toVaultRel(raw), raw, abs, group, bytes: stat.size, mtimeMs: stat.mtimeMs });
  }
  return out;
}

/**
 * 1 ファイルの扱いを決める（pure）。sha256 は「台帳より後に触られた」ときだけ要る（それまでは 'hash' を返す）。
 *   upload    … Drive に無い、または作り直した素材（作り直せる group だけ上書きする）
 *   attention … Drive と違うが自動で上書きしない（作り直せない素材・書き換えない group・日時で判断できない）
 *   stale     … Drive の方が新しい（手元の古い版で上書きしない・DN-0770）／別の作業コピーの作業中の版
 *   settling  … 書き込みの途中かもしれない。次の回に送る
 *   trashed   … Drive で片付けた中身と同じ（state.drive-trash）。上げ直さない
 * @param {{ file: { group: any, bytes: number, mtimeMs: number }, entry?: any, trashed?: { sha256: string, bytes: number }[], isMain?: boolean, sha256?: string | null, now?: number }} input
 */
export function decideBackup({ file, entry = null, trashed = [], isMain = true, sha256 = null, now = Date.now() }) {
  const settling = now - file.mtimeMs < SETTLE_MS;
  if (!entry && trashed.some((t) => t.bytes === file.bytes)) {
    if (!sha256) return 'hash';
    if (trashed.some((t) => t.sha256 === sha256)) return 'trashed';
  }
  if (!entry) return settling ? 'settling' : 'upload';
  const drift = driftDirection(file.mtimeMs, entry);
  if (drift === 'vault-newer') return file.bytes === entry.bytes ? 'same' : 'stale';
  if (!sha256) return 'hash';
  if (sha256 === entry.sha256) return 'same';
  if (settling) return 'settling';
  if (!isMain) return 'stale';
  if (drift === 'unknown' || file.group.immutable || !file.group.regenerable) return 'attention';
  return 'upload';
}

/** origin/develop の台帳の行（取れなければ例外） */
export function publishedManifestText(ref = 'origin/develop') {
  return git(['show', `${ref}:${MANIFEST_REPO_PATH}`]);
}

/** origin/develop の、Drive で片付けた記録（path → 行の配列）。記録がまだ無い版なら空 */
export function publishedTrashIndex(ref = 'origin/develop') {
  if (!git(['ls-tree', '--name-only', ref, '--', DRIVE_TRASH_REL]).trim()) return new Map();
  return trashIndex(parseDriveTrash(git(['show', `${ref}:${DRIVE_TRASH_REL}`])));
}

/** 消そうとしている checkout にだけある素材（台帳にも片付けた記録にも同じ大きさの行が無いもの）。どちらも origin/develop を見る */
export function unsavedDriveFiles(root, cfg, entries, trash = new Map()) {
  const known = (f) => entries[f.rel]?.bytes === f.bytes || (!entries[f.rel] && (trash.get(f.rel) ?? []).some((t) => t.bytes === f.bytes));
  return listDriveFiles(root, cfg).filter((f) => !known(f)).map((f) => f.raw);
}

/** base から work へ変わった行だけを latest に重ねる（pure）。保存の間に develop へ入った他の登録を消さない */
export function mergeManifestRows(base, work, latest) {
  const merged = { ...latest };
  for (const [rel, row] of Object.entries(work)) {
    if (JSON.stringify(row) !== JSON.stringify(base[rel])) merged[rel] = row;
  }
  return merged;
}
