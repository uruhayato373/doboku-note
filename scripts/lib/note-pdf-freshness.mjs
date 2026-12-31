/**
 * note に貼る配布 PDF が、Drive の控えの台帳（drive-manifest.json）と同じ版かを見る。
 *
 * 配布 PDF は Git に無いので、作業ツリーごとに版が食い違う。同期用の worktree に旧版が残ったまま
 * 「手元にある」だけで貼り直し、差し替え済みの 176 本が旧版へ戻った（2026-12-30・DN-1558）。
 *   setAsideStalePdfs … 同期の前に旧版をよける。よけた後は「手元に無い → 台帳の値で比べ、要る分だけ取り寄せる」に乗る
 *   pickRegisteredCopy … 記事直下と pdf/ に同名の PDF が 1 本ずつあるとき、控えで版が確かめられた pdf/ の新版を選ぶ
 *   staleProblem      … note へ貼る直前の関所。台帳に載っていて中身が違えば貼らない（台帳に無い PDF は対象外）
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { datasetPath } from './datasets.mjs';

const DRIVE_MANIFEST = datasetPath('state.drive-manifest');
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

/** 台帳にある note の配布 PDF（NFC の repo 相対パス → { rel, sha256 }）。読めない・0 件なら投げる（照合できないまま貼らない）。 */
export function vaultPdfs(root) {
  const entries = JSON.parse(readFileSync(join(root, DRIVE_MANIFEST), 'utf8')).entries || {};
  const map = new Map();
  for (const [rel, e] of Object.entries(entries)) {
    if (rel.startsWith('content/note/') && /\.pdf$/i.test(rel) && e.sha256) map.set(rel.normalize('NFC'), { rel, sha256: e.sha256, syncedAt: e.syncedAt ?? '' });
  }
  if (!map.size) throw new Error(`${DRIVE_MANIFEST} に note の配布 PDF が 0 件。版を照合できない`);
  return map;
}

/** 貼ってはいけない理由（同じ版か、台帳に無ければ null）。 */
export function staleProblem(file, root, vault = vaultPdfs(root)) {
  const rel = relative(root, resolve(root, file)).split(sep).join('/');
  const entry = vault.get(rel.normalize('NFC'));
  if (!entry || sha256(resolve(root, file)) === entry.sha256) return null;
  return `手元の PDF が Drive の控えと違う版: ${rel}\n`
    + `  控えが新しいなら: node scripts/storage/drive-vault-sync.mjs --pull --path '${entry.rel}' --commit\n`
    + '  手元が新しいなら: 先に Drive へ登録する（node scripts/storage/drive-vault-sync.mjs --group note-delivery-pdf --commit）';
}

/**
 * 同名の PDF が記事直下と pdf/ に 1 本ずつあるとき、貼る 1 本を控えの台帳から決める（決められなければ null＝貼らない）。
 * 建設部門は旧版（直下）と新版（pdf/）の両方を Drive に控えていて、記事のフォルダごと取り寄せると必ず 2 本そろう。
 * 名前だけでは選ばない: 2 本とも中身が控えと一致し、pdf/ のほうが後に登録されたときだけ pdf/ を選ぶ。
 */
export function pickRegisteredCopy(files, articleDir, root, vault = vaultPdfs(root)) {
  if (files.length !== 2) return null;
  const nested = files.find((f) => dirname(f) === join(articleDir, 'pdf'));
  const direct = files.find((f) => dirname(f) === articleDir);
  if (!nested || !direct) return null;
  const [n, d] = [nested, direct].map((f) => {
    const entry = vault.get(relative(root, f).split(sep).join('/').normalize('NFC'));
    return entry && sha256(f) === entry.sha256 ? entry : null;
  });
  return n?.syncedAt && d?.syncedAt && n.syncedAt > d.syncedAt ? nested : null;
}

/**
 * 手元の旧版を dest へ移す（消さない）。同期専用の worktree だけで使う。
 * @returns {{ checked: number, stale: string[] }} checked は手元にあって照合した件数
 */
export function setAsideStalePdfs(root, dest, { dryRun = false } = {}) {
  let checked = 0;
  const stale = [];
  for (const { rel, sha256: want } of vaultPdfs(root).values()) {
    const file = join(root, rel);
    if (!existsSync(file)) continue;
    checked++;
    if (sha256(file) === want) continue;
    stale.push(rel);
    if (dryRun) continue;
    const to = join(dest, rel);
    mkdirSync(dirname(to), { recursive: true });
    renameSync(file, to);
  }
  return { checked, stale };
}
