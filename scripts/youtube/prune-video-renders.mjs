#!/usr/bin/env node
/**
 * Driveクラウド照合済みの動画レンダーだけをローカルから除去する。
 * QA待ち・rendered の通常動画とサムネイルは作業セットとして残す。
 * 既定dry-run。--commitで削除する。
 *
 * --drive を付けると、ローカルではなく Drive の重複を片付ける: 公開が済んだ作品の `制作物/動画レンダー/` のうち、
 * `制作物/コンテンツ/`（content-media）に同じ sha256 があり、両方をクラウドで照合できたものだけをゴミ箱へ入れる。
 * 台帳（drive-manifest.json）から外し、記録（drive-trash.json）を残すところまで行う。完全削除はしない。
 *
 *   npm run youtube-renders:prune -- --cloud [--commit]   # ローカルの作業セット（Drive へ入れ終えた重複の手元の写しも含む）
 *   npm run youtube-renders:prune -- --drive [--limit N] [--commit]   # Drive の重複（先頭 N 件だけで試せる）。--commit の後は台帳と記録を commit する
 *   npm run youtube-renders:prune -- --drive --out <ファイル>          # 対象のパスを 1 行 1 件で書き出す
 *
 * exit 0 = 完了・対象なし / exit 1 = 照合できないものがある（--drive は 1 件も動かさずに止まる）・ゴミ箱へ入らなかったものがある
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync, readFileSync, readdirSync, rmdirSync, statSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { loadDriveConfig, loadDriveManifest, toVaultRel, vaultRelFor, writeDriveManifestAtomic } from '../lib/drive-vault.mjs';
import { DRIVE_TRASH_REL, appendDriveTrash, cloudMatch, dropTrashedRows, listCloud, loadDriveTrash, moveToDriveTrash, planPublishedDuplicates } from '../lib/drive-trash.mjs';
import { sha256File as sha256 } from '../lib/asset-storage.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { loadRegistry } from '../lib/content-registry.mjs';
import { loadVideoState } from '../lib/registry-video-state.mjs';

const ROOT = process.cwd(); // root-ok: テストが一時ディレクトリを cwd にして実行する
const BASE = join(ROOT, '.tmp/video-render');
const DRIVE_MANIFEST = join(ROOT, '.claude/state/assets/drive-manifest.json');
const DRIVE_CONFIG = join(ROOT, datasetPath('config.drive-vault'));
const argv = process.argv.slice(2);
const commit = argv.includes('--commit');
const verifyCloud = argv.includes('--cloud');
const arg = (name) => {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : null;
};
const verifiedListPath = resolve(ROOT, arg('--verified-list') ?? '.tmp/video-render-drive-ok.txt');

function removeEmptyDirs(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) removeEmptyDirs(path);
  }
  if (dir !== BASE && readdirSync(dir).length === 0) rmdirSync(dir);
}

/** content/ の文書が名指しする動画レンダーのパス（来歴の記録など。消すと参照が切れる） */
function referencedRenders() {
  const r = spawnSync('git', ['grep', '--no-index', '-IhoE', '\\.tmp/video-render/[^[:space:]"\'`)|,]+', '--', 'content'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0 && r.status !== 1) throw new Error(`参照を調べられません: ${r.stderr}`);
  return new Set(r.stdout.split('\n').filter(Boolean));
}

async function pruneDrive() {
  const cfg = loadDriveConfig();
  const live = loadDriveManifest({ path: DRIVE_MANIFEST });
  const groups = cfg.groups.filter((g) => ['video-render-artifact', 'content-media'].includes(g.id));
  const cloud = await listCloud(cfg, groups.map((g) => g.vaultDir));
  const { targets: all, held, unverified } = planPublishedDuplicates({
    entries: live.entries, publications: loadRegistry(ROOT).publications, referenced: referencedRenders(), cloud,
  });
  const targets = all.slice(0, Number(arg('--limit') ?? all.length));
  const inspected = Object.values(live.entries).filter((e) => e.group === 'video-render-artifact').length;
  const mib = (rows) => Number((rows.reduce((n, r) => n + r.bytes, 0) / 1048576).toFixed(2));
  console.log(JSON.stringify({
    mode: commit ? 'commit' : 'dry-run', target: 'drive', inspected, cloudFiles: cloud.size, planned: all.length, trash: targets.length,
    trashMiB: mib(targets.map((t) => t.entry)), held: Object.fromEntries(Object.entries(held).map(([k, v]) => [k, v.length])), unverified: unverified.length,
  }, null, 2));
  if (!inspected || !cloud.size) throw new Error('検査不成立: 台帳かクラウドの動画レンダーが 0 件です');
  if (unverified.length) {
    for (const u of unverified.slice(0, 20)) console.error(`  照合できない ${u.rel}: ${u.reason}`);
    throw new Error(`照合できないものが ${unverified.length} 件あるので、1 件も動かさずに止めました`);
  }
  if (arg('--out')) writeFileSync(resolve(ROOT, arg('--out')), targets.map((t) => `${t.rel}\t${t.keep}\n`).join(''));
  if (!commit || !targets.length) return;
  const result = await moveToDriveTrash({ cfg, targets, entries: live.entries, reason: '公開済みの動画レンダー。同じ中身が content-media にある' });
  appendDriveTrash(ROOT, result.rows);
  dropTrashedRows(live, result.rows);
  writeDriveManifestAtomic(live, cfg, { path: DRIVE_MANIFEST });
  console.log(`[video-render-prune] Drive の ${result.rows.length}件 / ${mib(result.rows)} MiB をゴミ箱へ入れました。台帳と ${DRIVE_TRASH_REL} を commit してください`);
  if (result.lostKeeps.length) throw new Error(`残す側がクラウドで一致しません。Drive のゴミ箱から戻してください: ${result.lostKeeps.slice(0, 5).join(', ')}`);
  if (result.deleteError || result.failed.length) throw new Error(`ゴミ箱で確認できなかったもの ${result.failed.length} 件（台帳に残した）: ${result.deleteError?.message ?? result.failed.slice(0, 5).join(', ')}`);
}

if (!existsSync(DRIVE_MANIFEST)) throw new Error('Drive台帳がありません');
if (argv.includes('--drive')) {
  try { await pruneDrive(); process.exit(0); } catch (error) { console.error(`[video-render-prune] FAIL: ${error.message}`); process.exit(1); }
}
if (!verifyCloud && !existsSync(verifiedListPath)) throw new Error(`クラウド照合済み一覧がありません: ${verifiedListPath}`);

const state = loadVideoState(ROOT);
const manifest = JSON.parse(readFileSync(DRIVE_MANIFEST, 'utf8'));
const archived = Object.entries(manifest.entries ?? {})
  .filter(([rel, entry]) => rel.startsWith('.tmp/video-render/') && entry.group === 'video-render-artifact');
// Drive の重複をゴミ箱へ入れた後も手元に残る写し。残した側（content-media）をクラウドで照合できたら、公開済みの派生物として消す
const retired = new Map(loadDriveTrash(ROOT).rows
  .filter((row) => row.group === 'video-render-artifact' && !manifest.entries[row.path] && existsSync(join(ROOT, row.path)))
  .map((row) => [row.path, row]));
const archivedPaths = new Set(archived.map(([rel]) => rel));
let verified;
if (verifyCloud) {
  const config = JSON.parse(readFileSync(DRIVE_CONFIG, 'utf8'));
  const group = config.groups.find((entry) => entry.id === 'video-render-artifact');
  if (!group) throw new Error('video-render-artifact group がありません');
  const remote = `${config.cloud.rcloneRemote}:${config.cloud.remoteRoot}/${group.vaultDir}`;
  const result = spawnSync('rclone', ['lsjson', '--hash', '--recursive', '--files-only', remote], {
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`Driveクラウド一覧を取得できません: ${result.stderr}`);
  const cloud = new Map(JSON.parse(result.stdout || '[]').map((item) => [item.Path, {
    md5: item.Hashes?.md5 ?? item.Hashes?.MD5,
    bytes: item.Size,
  }]));
  verified = new Set(archived.flatMap(([rel, entry]) => {
    // 台帳は lean format（vaultPath は導出値と一致するとき省かれる・DN-0172）。無ければ group から導く
    const key = toVaultRel(entry.vaultPath ?? vaultRelFor(rel, group)).replace(`${group.vaultDir}/`, '');
    const actual = cloud.get(key);
    return actual?.md5 === entry.md5 && actual.bytes === entry.bytes ? [rel] : [];
  }));
  if (retired.size) {
    const cfg = loadDriveConfig();
    const kept = await listCloud(cfg, [cfg.groups.find((entry) => entry.id === 'content-media').vaultDir]);
    const full = loadDriveManifest({ path: DRIVE_MANIFEST }).entries;
    for (const [rel, row] of retired) {
      if (full[row.keep]?.sha256 !== row.sha256 || !cloudMatch(kept, full[row.keep])) continue;
      verified.add(rel);
      archivedPaths.add(rel);
      manifest.entries[rel] = row;
    }
  }
} else {
  verified = new Set(readFileSync(verifiedListPath, 'utf8').split(/\r?\n/u).filter(Boolean));
}
if (verified.size === 0 || [...verified].some((rel) => !archivedPaths.has(rel))) {
  throw new Error(`purge gate失敗: verified=${verified.size} archived=${archived.length}`);
}

const rows = [];
for (const rel of [...verified].sort()) {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) continue;
  const entry = manifest.entries[rel];
  const info = statSync(abs);
  if (!info.isFile() || info.size !== entry.bytes || sha256(abs) !== entry.sha256) {
    throw new Error(`purge gate失敗: ローカル実体がDrive台帳と不一致 ${rel}`);
  }
  const inside = relative(BASE, abs).replace(/\\/g, '/');
  if (inside.startsWith('../') || inside === '..') throw new Error(`対象外パスです: ${rel}`);
  const packId = inside.split('/')[0];
  const longformStatus = state.packs?.[packId]?.derivatives?.longform?.status;
  const isLongformFinal = inside === `${packId}/video.mp4` || inside === `${packId}/img/00-cover.png`;
  const keep = isLongformFinal && !['scheduled', 'published'].includes(longformStatus);
  rows.push({ rel, abs, bytes: info.size, keep });
}

const targets = rows.filter((row) => !row.keep);
const kept = rows.filter((row) => row.keep);
const bytes = targets.reduce((sum, row) => sum + row.bytes, 0);
console.log(JSON.stringify({
  mode: commit ? 'commit' : 'dry-run',
  archived: archived.length,
  cloudVerified: verified.size,
  local: rows.length,
  prune: targets.length,
  keep: kept.length,
  pruneMiB: Number((bytes / 1048576).toFixed(2)),
}, null, 2));
for (const row of kept) console.log(`  KEEP ${row.rel}`);

if (!commit) process.exit(0);
for (const row of targets) unlinkSync(row.abs);
removeEmptyDirs(BASE);
console.log(`[video-render-prune] ${targets.length}件 / ${(bytes / 1048576).toFixed(2)} MiB を削除しました`);
