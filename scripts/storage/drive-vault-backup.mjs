#!/usr/bin/env node
/**
 * drive-vault-backup.mjs — 手元にしか無い素材（動画・Instagram・X・配布 PDF・原本など）を毎日 Drive へ保存する。
 * ---------------------------------------------------------------------------
 * 毎日 04:17 の掃除（scripts/scheduled/disk-hygiene.sh）が、消す前に --commit で回す。対象は config/drive-vault.json の
 * active な group すべてで、本体と全 worktree を見る。判定は scripts/lib/drive-vault-backup.mjs。
 *
 *   1. 前の回までに保存した分が、クラウドまで上がったかを Drive API の md5 で照合する（中身は保存のときに読み直してある。
 *      --deep は全件をダウンロードし直すので使わない: 8,128 件で約 2 時間かかる・2026-12-28）
 *   2. Drive に無い素材と、作り直した素材（作り直せる group だけ）を保存する。コピーと sha256 の照合は drive-vault-sync が行う
 *   3. 変わった台帳の行だけを origin/develop に重ねて push する。作業ツリーには触らない
 *
 *   npm run drive-vault-backup              # 何を保存するかだけ出す（書かない）
 *   npm run drive-vault-backup -- --commit  # 保存・照合・台帳の push
 *
 * exit 0 = 保存漏れなし / exit 1 = 保存・照合・push の失敗、または人が決める素材がある
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { loadDriveConfig, loadDriveManifest, realBytesAndHashes, writeDriveManifestAtomic } from '../lib/drive-vault.mjs';
import { MANIFEST_REPO_PATH, decideBackup, git, listDriveFiles, mergeManifestRows, publishedManifestText, publishedTrashIndex } from '../lib/drive-vault-backup.mjs';
import { loadConfig as loadHygieneConfig } from '../local/disk-hygiene.mjs';
import { parseWorktreeList } from '../lib/disk-hygiene.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const TAG = '[drive-vault-backup]';
const COMMIT = process.argv.includes('--commit');
/** Drive アプリが固まると読み書きが返らない（2026-12-12 に土曜の収集で実測）。子に切り出して打ち切る */
const COPY_TIMEOUT_MS = 90 * 60_000;
const VERIFY_TIMEOUT_MS = 30 * 60_000;
/** クラウドへ上がるのを待つ時間と、照合をさかのぼる日数 */
const UPLOAD_GRACE_MS = 12 * 3_600_000;
const VERIFY_LOOKBACK_MS = 30 * 86_400_000;

const cfg = loadDriveConfig();
const work = mkdtempSync(join(tmpdir(), 'drive-vault-backup-'));
const manifestPath = join(work, 'manifest.json');
const problems = [];

function sync(label, args, timeout) {
  const r = spawnSync(process.execPath, [join(REPO_ROOT, 'scripts/storage/drive-vault-sync.mjs'), ...args], {
    cwd: REPO_ROOT, encoding: 'utf8', timeout, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, DOBOKU_DRIVE_MANIFEST: manifestPath },
  });
  const tail = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-20).join('\n');
  console.log(tail);
  if (r.status !== 0) problems.push(`${label}: ${r.error?.code === 'ETIMEDOUT' ? `${timeout / 60_000} 分で打ち切り（Google ドライブ アプリの状態を確かめる）` : `exit ${r.status}`}`);
}

const pathsFile = (name, paths) => {
  const file = join(work, name);
  writeFileSync(file, `${paths.join('\n')}\n`);
  return file;
};

/** 本体と worktree の素材を見て、扱いごとに分ける */
async function plan(entries) {
  const roots = parseWorktreeList(git(['worktree', 'list', '--porcelain'])).filter((w) => !w.prunable && !w.bare);
  const trash = publishedTrashIndex();
  const uploads = [];
  const attention = [];
  const counts = {};
  const drifted = new Set();
  const queued = new Set();
  let total = 0;
  for (const [index, { path: root }] of roots.entries()) {
    const files = listDriveFiles(root, cfg);
    total += files.length;
    const picked = [];
    for (const file of files) {
      const input = { file, entry: entries[file.rel], trashed: trash.get(file.rel), isMain: index === 0 };
      let decision = queued.has(file.rel) ? 'same' : decideBackup(input);
      if (decision === 'hash') decision = decideBackup({ ...input, sha256: (await realBytesAndHashes(file.abs)).sha256 });
      counts[decision] = (counts[decision] ?? 0) + 1;
      if (index === 0 && !['same', 'trashed'].includes(decision)) drifted.add(file.rel);
      if (decision === 'attention') attention.push(file.rel);
      if (decision === 'upload') { picked.push(file); queued.add(file.rel); }
    }
    if (picked.length) uploads.push({ root, files: picked });
  }
  return { roots, uploads, attention, counts, drifted, total };
}

/** 変わった行だけを最新の origin/develop に重ねて push する。取り合いに負けたら取り直す */
function publish(baseText) {
  const read = (path) => loadDriveManifest({ path, hydrate: false }).entries;
  const basePath = join(work, 'base.json');
  writeFileSync(basePath, baseText);
  const base = read(basePath);
  const mine = read(manifestPath);
  const rows = Object.keys(mine).filter((rel) => JSON.stringify(mine[rel]) !== JSON.stringify(base[rel])).length;
  if (!rows) { console.log(`${TAG} 台帳の変更なし`); return; }
  const next = join(work, 'next.json');
  const env = { ...process.env, GIT_INDEX_FILE: join(work, 'index') };
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    git(['fetch', '-q', 'origin', 'develop']);
    const parent = git(['rev-parse', 'origin/develop']).trim();
    writeFileSync(next, publishedManifestText(parent));
    const latest = loadDriveManifest({ path: next });
    latest.entries = mergeManifestRows(loadDriveManifest({ path: basePath }).entries, loadDriveManifest({ path: manifestPath }).entries, latest.entries);
    writeDriveManifestAtomic(latest, cfg, { path: next });
    const blob = git(['hash-object', '-w', next]).trim();
    git(['read-tree', parent], { env });
    git(['update-index', '--cacheinfo', `100644,${blob},${MANIFEST_REPO_PATH}`], { env });
    const tree = git(['write-tree'], { env }).trim();
    const commit = git(['commit-tree', tree, '-p', parent, '-m', `chore(drive): 素材の自動保存の台帳 ${rows} 件 ${new Date().toISOString().slice(0, 16)}Z [skip ci]`]).trim();
    if (spawnSync('git', ['push', '-q', 'origin', `${commit}:refs/heads/develop`], { cwd: REPO_ROOT, encoding: 'utf8' }).status === 0) {
      console.log(`${TAG} 台帳を develop へ push した（${rows} 件・${commit.slice(0, 9)}）`);
      return;
    }
  }
  problems.push('台帳を develop へ push できなかった（保存した実体は Drive にある。次の回が台帳だけ書き直す）');
}

async function main() {
  git(['fetch', '-q', 'origin', 'develop']);
  const baseText = publishedManifestText();
  writeFileSync(manifestPath, baseText);
  const { entries } = loadDriveManifest({ path: manifestPath });
  const now = Date.now();
  const { roots, uploads, attention, counts, drifted, total } = await plan(entries);
  const uploadCount = uploads.reduce((n, u) => n + u.files.length, 0);
  const uploadBytes = uploads.reduce((n, u) => n + u.files.reduce((m, f) => m + f.bytes, 0), 0);
  console.log(`${TAG} checkout ${roots.length} 本・素材 ${total} 件を実検査: ${Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(' / ')}`);
  if (!total) { problems.push('素材が 1 件も見つからない（検査不成立）'); return; }
  for (const { root, files } of uploads) for (const f of files.slice(0, 5)) console.log(`  保存する: ${f.rel}（${root}）`);
  if (attention.length) problems.push(`人が決める素材 ${attention.length} 件（作り直せない素材が Drive と違う。例: ${attention.slice(0, 3).join(' / ')}）`);

  const unconfirmed = Object.entries(entries).filter(([rel, e]) => {
    const age = now - Date.parse(e.syncedAt ?? '');
    return !e.adopted && age > UPLOAD_GRACE_MS && age < VERIFY_LOOKBACK_MS && !drifted.has(rel);
  }).map(([rel]) => rel);
  console.log(`${TAG} 保存 ${uploadCount} 件（${(uploadBytes / 1048576).toFixed(1)} MiB）・クラウド到達の照合 ${unconfirmed.length} 件${COMMIT ? '' : '（--commit なしなので書かない）'}`);
  if (!COMMIT) return;

  if (unconfirmed.length) sync('クラウド到達の照合', ['--verify', '--cloud', '--sample', '10', '--paths-file', pathsFile('verify.txt', unconfirmed)], VERIFY_TIMEOUT_MS);
  for (const [i, { root, files }] of uploads.entries()) {
    sync(`保存（${root}）`, ['--source-root', root, '--paths-file', pathsFile(`upload-${i}.txt`, files.map((f) => f.raw)), '--commit'], COPY_TIMEOUT_MS);
  }
  publish(baseText);
}

try { await main(); } catch (e) { problems.push(String(e.message).split('\n')[0]); }
rmSync(work, { recursive: true, force: true });
if (problems.length) {
  for (const p of problems) console.error(`${TAG} ✗ ${p}`);
  process.exit(1);
}
if (COMMIT) {
  const stamp = loadHygieneConfig().driveBackupStampPath[process.platform]?.replace(/^~/, homedir());
  if (stamp) { mkdirSync(dirname(stamp), { recursive: true }); writeFileSync(stamp, `${new Date().toISOString()}\n`); }
}
console.log(`${TAG} ✓ 保存漏れなし${COMMIT ? '' : '（計画のみ）'}`);
