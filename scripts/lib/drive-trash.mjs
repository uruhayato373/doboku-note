/**
 * drive-trash.mjs — Drive vault のファイルをゴミ箱へ入れ、台帳から外し、消した記録を残す共通部品。
 * 読み手: scripts/youtube/prune-video-renders.mjs（公開後の重複の掃除）・drive-vault-backup・disk-hygiene・check-drive-vault（消した記録だけ）。
 *
 * 決まり（2026-12-28）:
 *   - 使うのはゴミ箱への移動だけ。完全削除とゴミ箱を空にする操作は実装しない（30 日以内は Drive の画面から戻せる）
 *   - 中身の一致はクラウドの sha256・md5・容量で確かめる。同じパスに 2 つある・ハッシュが違うものは消さない
 *   - ゴミ箱で同じファイル ID を見つけたものだけを台帳から外し、記録（state.drive-trash）に載せる
 *   - 消した記録は、手元に残った同じ中身を毎日の自動保存が Drive へ上げ直すのを止める
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { datasetPath } from './datasets.mjs';
import { toVaultRel } from './drive-vault.mjs';

export const DRIVE_TRASH_REL = datasetPath('state.drive-trash');

// ------------------------------------------------------------------ 消した記録

const NOTE = 'Drive のゴミ箱へ入れたファイルの記録。keep は残した側（同じ中身か現行版）。30 日以内は driveFileId で Drive のゴミ箱から戻せる。戻したら行を外し、台帳（drive-manifest）へ登録し直す。';

export function parseDriveTrash(text) {
  const doc = JSON.parse(text);
  if (doc.schemaVersion !== 1 || !Array.isArray(doc.rows)) throw new Error('drive-trash: 記録の形が違う');
  return doc;
}

export function loadDriveTrash(root) {
  const file = join(root, DRIVE_TRASH_REL);
  return existsSync(file) ? parseDriveTrash(readFileSync(file, 'utf8')) : { schemaVersion: 1, note: NOTE, rows: [] };
}

/** 1 行 1 件で足す（drive-manifest と同じく diff を読めるようにする） */
export function appendDriveTrash(root, rows) {
  const doc = loadDriveTrash(root);
  const all = [...doc.rows, ...rows];
  const text = `{\n  "schemaVersion": 1,\n  "note": ${JSON.stringify(NOTE)},\n  "rows": [\n${all.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]\n}\n`;
  parseDriveTrash(text);
  const file = join(root, DRIVE_TRASH_REL);
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
}

/** path → 消した中身の行（同じパスを 2 回消すこともある） */
export function trashIndex(doc) {
  const index = new Map();
  for (const row of doc.rows) index.set(row.path, [...(index.get(row.path) ?? []), row]);
  return index;
}

// ------------------------------------------------------------------ クラウド（rclone）

const run = promisify(execFile);
async function rclone(args) {
  try { return (await run('rclone', args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 })).stdout; }
  catch (e) { throw new Error(`rclone ${args[0]} が失敗: ${String(e.stderr || e.message).slice(0, 400)}`); }
}

/** vault 相対パス → { id, md5, sha256, bytes }[]。Drive は同じ名前のファイルを 2 つ持てるので配列で返す。フォルダごとに並列で取る */
export async function listCloud(cfg, vaultDirs, opts = {}) {
  return new Map((await Promise.all(vaultDirs.map((dir) => listDir(cfg, dir, opts)))).flatMap((m) => [...m]));
}

async function listDir(cfg, vaultDir, { args = [] }) {
  const out = new Map();
  const text = await rclone(['lsjson', '--hash', '--recursive', '--files-only', ...args, `${cfg.cloud.rcloneRemote}:${cfg.cloud.remoteRoot}/${vaultDir}`]);
  for (const item of JSON.parse(text || '[]')) {
    const key = toVaultRel(`${vaultDir}/${item.Path}`);
    out.set(key, [...(out.get(key) ?? []), { id: item.ID, md5: item.Hashes?.md5, sha256: item.Hashes?.sha256, bytes: item.Size }]);
  }
  return out;
}

/** 台帳の行と同じ中身がクラウドに 1 つだけあれば、そのファイルを返す（無ければ null） */
export function cloudMatch(cloud, entry) {
  const files = cloud.get(entry.vaultPath) ?? [];
  const [f] = files;
  return files.length === 1 && f.id && f.sha256 === entry.sha256 && f.md5 === entry.md5 && f.bytes === entry.bytes ? f : null;
}

// ------------------------------------------------------------------ 公開後の重複の判定（pure）

const isLive = (p) => p.status === 'published';
const isSettled = (p) => p.status === 'published' || p.status === 'stopped';

/**
 * 動画レンダーのうち、公開が済んで content-media に同じ中身があるものを選ぶ。
 * - 通常動画の素材: その作品の通常動画が全部 published か stopped で、published が 1 本以上
 * - shorts/<key>/: その Shorts の公開行も同じ条件（停止・下書きの Shorts は stage-youtube-shorts-r2 がこのパスを読む）
 * - 文書が名指しするパス（pop-image.json の来歴など）は残す
 * @returns {{ targets: { rel: string, entry: any, keep: string, file: any }[], held: Record<string, string[]>, unverified: { rel: string, reason: string }[] }}
 */
export function planPublishedDuplicates({ entries, publications, referenced, cloud }) {
  const bySha = new Map();
  for (const [rel, e] of Object.entries(entries)) if (e.group === 'content-media') bySha.set(e.sha256, [...(bySha.get(e.sha256) ?? []), rel]);
  const targets = [];
  const held = {};
  const unverified = [];
  const hold = (reason, rel) => { (held[reason] ??= []).push(rel); };
  for (const [rel, entry] of Object.entries(entries)) {
    if (entry.group !== 'video-render-artifact' || entry.adopted) continue;
    const [work, kind, key] = rel.replace(/^\.tmp\/video-render\//, '').split('/');
    const pubs = publications.filter((p) => p.channel === 'youtube' && p.work === work);
    const settled = (list) => list.some(isLive) && list.every(isSettled);
    if (!settled(pubs.filter((p) => p.format === 'longform'))) { hold('通常動画が公開済みでない', rel); continue; }
    if (kind === 'shorts' && !settled(pubs.filter((p) => p.format === 'short' && p.variant === key))) { hold('Shorts が公開済みでない', rel); continue; }
    const keeps = bySha.get(entry.sha256);
    if (!keeps) { hold('content-media に同じ中身が無い', rel); continue; }
    if (referenced.has(rel)) { hold('文書がこのパスを指す', rel); continue; }
    const file = cloudMatch(cloud, entry);
    const keep = keeps.find((k) => cloudMatch(cloud, entries[k]));
    if (!file) unverified.push({ rel, reason: '消す側がクラウドの sha256・md5・容量と一致しない' });
    else if (!keep) unverified.push({ rel, reason: `残す側がクラウドで一致しない（${keeps[0]}）` });
    else targets.push({ rel, entry, keep, file });
  }
  return { targets, held, unverified };
}

// ------------------------------------------------------------------ ゴミ箱へ入れる

/**
 * targets をゴミ箱へ入れ、ゴミ箱で同じ ID を確かめたものだけを記録用の行にして返す。確かめられなかったもの（failed）と、照合できなくなった残す側（lostKeeps）も返す。
 * 台帳と記録の書き込みは呼び出し側が行う（返った行だけを対象にする）。
 * @param {{ cfg: any, targets: { rel: string, entry: any, keep: string, file: any }[], entries: any, reason: string, now?: string }} input
 */
export async function moveToDriveTrash({ cfg, targets, entries, reason, now = new Date().toISOString() }) {
  if (!targets.length) return { rows: [], failed: [], lostKeeps: [], deleteError: null };
  const groupDir = (id) => cfg.groups.find((g) => g.id === id).vaultDir;
  const work = mkdtempSync(join(tmpdir(), 'drive-trash-'));
  const remote = `${cfg.cloud.rcloneRemote}:${cfg.cloud.remoteRoot}`;
  const groupDirs = [...new Set(targets.flatMap((t) => [t.entry.group, entries[t.keep].group]))].map(groupDir);
  let deleteError = null;
  let live;
  let trashedIds;
  try {
    const list = join(work, 'files.txt');
    writeFileSync(list, `${targets.map((t) => t.entry.vaultPath).join('\n')}\n`);
    // --drive-use-trash は既定 true だが、設定や環境変数で変わっても完全削除にならないよう毎回明示する
    try { await rclone(['delete', '--drive-use-trash=true', '--files-from-raw', list, remote]); } catch (e) { deleteError = e; }
    // 途中で失敗しても、入った分は確かめて記録する（記録の無い削除を残さない）。ゴミ箱は対象だけを引く（全体の走査は 1 分近くかかる）
    const [listed, inTrash] = await Promise.all([
      listCloud(cfg, groupDirs),
      rclone(['lsjson', '--recursive', '--files-only', '--drive-trashed-only', '--files-from-raw', list, remote]),
    ]);
    live = listed;
    trashedIds = new Set(JSON.parse(inTrash || '[]').map((f) => f.ID));
  } finally { rmSync(work, { recursive: true, force: true }); }
  const rows = [];
  const failed = [];
  for (const t of targets) {
    const stillLive = (live.get(t.entry.vaultPath) ?? []).some((f) => f.id === t.file.id);
    if (stillLive || !trashedIds.has(t.file.id)) { failed.push(t.rel); continue; }
    const { group, vaultPath, sha256, md5, bytes } = t.entry;
    rows.push({ path: t.rel, group, vaultPath, driveFileId: t.file.id, sha256, md5, bytes, keep: t.keep, reason, trashedAt: now });
  }
  const lostKeeps = targets.filter((t) => !cloudMatch(live, entries[t.keep])).map((t) => t.keep);
  return { rows, failed, lostKeeps, deleteError };
}

/** 台帳から消した行を外す（loadDriveManifest で読んだ manifest を書き換える） */
export function dropTrashedRows(manifest, rows) {
  for (const { path, sha256 } of rows) if (manifest.entries[path]?.sha256 === sha256) delete manifest.entries[path];
}
