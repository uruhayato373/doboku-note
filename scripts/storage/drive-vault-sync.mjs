#!/usr/bin/env node
// drive-vault-sync.mjs — 人か手元のスクリプトだけが使うアセットを Google Drive vault へ置く／取り戻す。
//
// R2 系の asset-offload / asset-hydrate と同じ契約を Drive 宛に移したもの:
//   - 既定は dry-run。書き込みは --commit（取り戻しの --pull も同じ。DN-0631）。**ローカル削除も git 追跡解除もしない**（別操作・別承認）
//   - コピー後に vault 側から読み直し、sha256 が一致したものだけ台帳へ載せる
//   - 台帳（.claude/state/assets/drive-manifest.json）には vault 相対パスだけを書く
//
// 使い方:
//   node scripts/storage/drive-vault-sync.mjs --group video-render-artifact                 # dry-run（ローカル → vault の計画）
//   node scripts/storage/drive-vault-sync.mjs --group video-render-artifact --commit        # 実コピー
//   node scripts/storage/drive-vault-sync.mjs --group textbook-source-pdf --from-r2 --dedupe-by-sha --commit
//                                                                                   # R2 にしか無いものを vault へ。既に vault にある同一 sha256 は採用（adopt）
//   node scripts/storage/drive-vault-sync.mjs --group X --verify [--deep] [--cloud] --out .tmp/x-ok.txt
//   node scripts/storage/drive-vault-sync.mjs --group X --verify --deep --cloud --commit   # 3 者が一致した行に Drive のファイル ID（driveFileId）と verifiedAt を書く
//   node scripts/storage/drive-vault-sync.mjs --group X --verify --deep --cloud --commit --paths-file <一覧>  # 一覧（1 行 1 パス）の行だけを照合する（採用表紙だけなど・DN-1038）
//                                                                                   # local ↔ 台帳 ↔ vault（--cloud で Drive API の md5 も）
//   node scripts/storage/drive-vault-sync.mjs --paths-file <一覧> [--source-root <別の checkout>] --commit   # 一覧の行だけを保存する（毎日の自動保存 drive-vault-backup が使う）
//   node scripts/storage/drive-vault-sync.mjs --pull --path 'content/note/技術士総監/x/pdf/' --dry-run # 取り戻す件数と合計サイズ（--commit なしの既定）
//   node scripts/storage/drive-vault-sync.mjs --pull --path 'content/note/技術士総監/x/pdf/' --commit  # vault → repo
//   node scripts/storage/drive-vault-sync.mjs --group white-paper-source-pdf --from-vault --commit
//                                                                                   # vault にだけある原本をその場で読み、台帳へ登録する（vault へは書かない）
//   node scripts/storage/drive-vault-sync.mjs --group past-exam-source-pdf --from-vault --cloud --commit
//                                                                                   # マウントを読まず Drive API のハッシュ（rclone）で登録する（クラウドにしか無いファイルの取り寄せがタイムアウトするとき）
//
// exit 0 = 成功（dry-run 含む） / exit 1 = 検証失敗・対象 0 件・マウント無しで書けない・リモート未設定で --cloud
//
// 設定: config/drive-vault.json / 台帳: .claude/state/assets/drive-manifest.json

import { execFileSync, spawnSync } from 'node:child_process';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { isTransientReadError } from '../lib/transient-read-error.mjs';
import {
  loadDriveConfig, resolveVaultRoot, driveGroupFor, vaultRelFor, vaultAbsFor,
  realBytesAndHashes, loadDriveManifest, writeDriveManifestAtomic, sanitizeDriveEntry, toVaultRel, repoRelForVault, immutableConflict } from '../lib/drive-vault.mjs';
import { loadManifest as loadR2Manifest, loadConfig as loadR2Config, loadEnvLocal, makeS3, hasR2Credentials, imageSize } from '../lib/asset-storage.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { listFiles } from '../lib/fs-walk.mjs';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const val = (n, d = null) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };

const GROUP_ID = val('--group');
const PATH_PREFIX = val('--path');
const PATHS_FILE = val('--paths-file');
const SOURCE_ROOT = val('--source-root', REPO_ROOT);
const COMMIT = flag('--commit');
const FROM_R2 = flag('--from-r2');
const FROM_VAULT = flag('--from-vault');
const DEDUPE = flag('--dedupe-by-sha');
const VERIFY = flag('--verify');
const DEEP = flag('--deep');
const CLOUD = flag('--cloud');
const PULL = flag('--pull');
const FORCE = flag('--force');
const OUT_LIST = val('--out');
const SAMPLE = Number(val('--sample', '50')) || 50;
const CONCURRENCY = Math.max(1, Number(val('--concurrency', '4')) || 4);
const NAME = 'drive-vault-sync';
const mib = (b) => (b / 1048576).toFixed(1);

const git = (args) =>
  execFileSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: REPO_ROOT, encoding: 'utf-8', maxBuffer: 512 * 1024 * 1024 });

const die = (msg, code = 1) => { console.error('[' + NAME + '] FAIL: ' + msg); process.exit(code); };

async function main() {
  const cfg = loadDriveConfig();
  if (!GROUP_ID && !PATH_PREFIX && !PATHS_FILE) {
    die('--group か --path か --paths-file のどれかが要る。group: ' + cfg.groups.map((g) => g.id).join(' / '));
  }
  const group = GROUP_ID ? cfg.groups.find((g) => g.id === GROUP_ID) : null;
  if (GROUP_ID && !group) die('未知の group "' + GROUP_ID + '"。group: ' + cfg.groups.map((g) => g.id).join(' / '));

  const mount = resolveVaultRoot({ cfg });
  const manifest = loadDriveManifest();

  if (VERIFY) return await verify(cfg, group, mount, manifest);
  if (PULL) return await pull(cfg, group, mount, manifest);
  return await push(cfg, group, mount, manifest);
}

// ------------------------------------------------------------------ 対象の列挙

/** ローカルのワークツリー（追跡 ∪ ignore 済み）から Drive group に属するものを列挙する。 */
function listLocalTargets(cfg, group) {
  const listed = PATHS_FILE
    ? readFileSync(PATHS_FILE, 'utf8').split('\n').filter(Boolean)
    : [...git(['ls-files']).split('\n'), ...git(['ls-files', '--others', '--ignored', '--exclude-standard']).split('\n')].filter(Boolean);
  const out = [];
  for (const raw of new Set(listed)) {
    const rel = toVaultRel(raw);
    if (PATH_PREFIX && !rel.startsWith(toVaultRel(PATH_PREFIX))) continue;
    const g = driveGroupFor(rel, cfg);
    if (!g) continue;
    if (group && g.id !== group.id) continue;
    const abs = join(SOURCE_ROOT, raw);
    if (!existsSync(abs)) continue;
    out.push({ rel, group: g, source: 'local', abs });
  }
  return out;
}

/** R2 台帳（asset-storage の manifest.json）から、同名 group のエントリを列挙する。 */
function listR2Targets(cfg, group) {
  const r2 = loadR2Manifest();
  const r2cfg = loadR2Config();
  const out = [];
  for (const [rel0, e] of Object.entries(r2.entries || {})) {
    const rel = toVaultRel(rel0);
    if (PATH_PREFIX && !rel.startsWith(toVaultRel(PATH_PREFIX))) continue;
    const g = driveGroupFor(rel, cfg);
    if (!g) continue;
    if (group && g.id !== group.id) continue;
    if (!e.sha256 || !e.bytes || !e.r2Key || !e.bucket) continue;
    const bucketName = r2cfg.buckets?.[e.bucket]?.name;
    if (!bucketName) continue;
    out.push({ rel, group: g, source: 'r2', r2: { bucketName, key: e.r2Key, sha256: e.sha256, bytes: e.bytes } });
  }
  return out;
}

/**
 * vault の group.vaultDir 配下にだけある原本を列挙する（--from-vault）。repo 側のキーは keyFrom の逆で導く。
 * 2026-10-07: 原資料PDF/白書 の 44 件が台帳に無く、図の原典探しが白書をネットから取得した（DN-0564）。
 */
function listVaultTargets(cfg, group, mount) {
  if (!group) die('--from-vault には --group が要る');
  if (!mount.root) die('vault のマウントが無いので読めない。' + mount.reason);
  const base = vaultAbsFor(mount.root, group.vaultDir);
  if (!existsSync(base)) die('vault に ' + group.vaultDir + ' が無い');
  const out = [];
  const skipped = [];
  const walk = (abs, relDir) => {
    for (const d of readdirSync(abs, { withFileTypes: true })) {
      if (d.name.startsWith('.')) continue;
      const childRel = relDir ? relDir + '/' + d.name : d.name;
      if (d.isDirectory()) { walk(join(abs, d.name), childRel); continue; }
      const vaultRel = toVaultRel(group.vaultDir).replace(/\/+$/, '') + '/' + toVaultRel(childRel);
      const rel = repoRelForVault(vaultRel, group, cfg);
      if (!rel) { skipped.push(vaultRel); continue; }
      if (PATH_PREFIX && !rel.startsWith(toVaultRel(PATH_PREFIX))) continue;
      out.push({ rel, group, source: 'vault', abs: join(abs, d.name) });
    }
  };
  walk(base, '');
  if (skipped.length) console.log('  group の pathRegex に合わないので登録しない: ' + skipped.length + ' 件（例: ' + skipped.slice(0, 3).join(' / ') + '）');
  return out;
}

// ------------------------------------------------------------------ push（repo/R2 → vault）

async function push(cfg, group, mount, manifest) {
  // 書き換えない group（immutable）は、名前に中身の sha を入れて別名で置く前提。上書きの経路を作らない（DN-0589 の再発防止）
  if (FORCE && group?.immutable) die('--force は書き換えない group（' + group.id + '）では使えない。描き直したものは別名（sha 入り）で置く');
  let targets = FROM_R2 ? listR2Targets(cfg, group) : FROM_VAULT ? listVaultTargets(cfg, group, mount) : listLocalTargets(cfg, group);
  const totalCount = targets.length;
  if (totalCount === 0) {
    console.error('[' + NAME + '] 対象 0 件（source=' + (FROM_R2 ? 'R2 台帳' : FROM_VAULT ? 'vault' : 'ローカル') + (group ? ' / group=' + group.id : '') + (PATH_PREFIX ? ' / path=' + PATH_PREFIX : '') + '）。');
    if (group) console.error('  pathRegex: ' + group.match.pathRegex);
    console.error('  既に同期済みか、指定が実体と合っていない。検査不成立として exit 1。' + (FROM_R2 ? '' : ' R2 にしか無いものは --from-r2。'));
    process.exit(1);
  }

  // 既に台帳にあり sha256 が一致するものは既定で省く（再実行で転送量を二重にしない）
  if (!FORCE) {
    const before = targets.length;
    targets = targets.filter((t) => {
      const cur = manifest.entries[t.rel];
      if (!cur) return true;
      if (t.source === 'r2') return cur.sha256 !== t.r2.sha256;
      return true; // ローカル源は後段で実測して比較する
    });
    if (before !== targets.length) console.log('  台帳と sha256 が一致するため省いた: ' + (before - targets.length) + ' 件（--force で作り直す）');
  }

  console.log('[' + NAME + '] source=' + (FROM_R2 ? 'R2 台帳' : FROM_VAULT ? 'vault（その場で読んで登録）' : 'ローカル') + ' / 対象 ' + totalCount + ' 件 / mode=' + (COMMIT ? 'COMMIT（vault へ書く）' : 'DRY-RUN'));
  console.log('  mount: ' + (mount.root ? mount.root + '（' + mount.source + '）' : '無し — ' + mount.reason));

  // 計画（vault 相対パス）を先に組む。keyFrom の導出に失敗するものはここで落ちる。
  const rows = [];
  const planErrors = [];
  for (const t of targets) {
    try { rows.push({ ...t, vaultRel: manifest.entries[t.rel]?.adopted ? manifest.entries[t.rel].vaultPath : vaultRelFor(t.rel, t.group) }); }
    catch (e) { planErrors.push([t.rel, e.message]); }
  }
  if (planErrors.length) {
    console.error('  vault パスを導けないものが ' + planErrors.length + ' 件:');
    for (const [p, m] of planErrors.slice(0, 10)) console.error('    ' + p + ' — ' + m);
    process.exit(1);
  }

  if (!COMMIT) {
    for (const r of rows.slice(0, 10)) console.log('  ' + r.rel + '\n      → ' + r.vaultRel + (r.source === 'r2' ? '  [R2: ' + r.r2.bucketName + ':' + r.r2.key + ']' : ''));
    if (rows.length > 10) console.log('  ... ほか ' + (rows.length - 10) + ' 件');
    console.log('\n[' + NAME + '] DRY-RUN のため vault へは 1 バイトも書いていない。実行は --commit。');
    console.log('  なお --commit してもローカル削除・git 追跡解除・R2 側の削除は行わない（別操作・別承認）。');
    return;
  }
  if (!mount.root) die('vault のマウントが無いので書けない。' + mount.reason);

  // dedupe 索引: vault の dedupeScan 配下を全て読んで sha256 → vault 相対パス
  let dedupeIndex = null;
  if (DEDUPE) {
    dedupeIndex = new Map();
    // 対象と同じ拡張子だけ索引する。原資料PDF/ にはページ画像 1 万枚超が同居しており、
    // PDF を探すのに JPEG まで全部読むと 3.4GB 余計に読む（2026-09-05 初回実行で実測）。
    const exts = new Set(rows.map((r) => (r.rel.split('.').pop() || '').toLowerCase()));
    for (const scanDir of cfg.dedupeScan || []) {
      const absDir = vaultAbsFor(mount.root, scanDir);
      if (!existsSync(absDir)) continue;
      // 隠しファイル・隠しディレクトリ（. で始まる名前）は数えない
      const files = listFiles(absDir, { skipDir: (_p, name) => name.startsWith('.'), match: (_p, name) => !name.startsWith('.') });
      const picked = files.filter((f) => exts.has((f.split('.').pop() || '').toLowerCase()));
      console.log('  dedupe 索引: ' + scanDir + ' の ' + files.length + ' ファイルのうち拡張子 {' + [...exts].join(',') + '} の ' + picked.length + ' 件を読んでハッシュ化 ...');
      files.length = 0; files.push(...picked);
      for (const f of files) {
        const h = await realBytesAndHashes(f);
        const rel = toVaultRel(f.slice(mount.root.length + 1));
        if (!dedupeIndex.has(h.sha256)) dedupeIndex.set(h.sha256, rel);
      }
    }
  }

  let s3 = null;
  let GetObjectCommand = null;
  if (FROM_R2) {
    loadEnvLocal();
    if (!hasR2Credentials()) die('--from-r2 には R2 credential が要る（.env.local）。');
    s3 = await makeS3();
    ({ GetObjectCommand } = await import('@aws-sdk/client-s3'));
  }

  const cloudForVault = FROM_VAULT && CLOUD ? cloudHashes(cfg, rows.map((r) => r.vaultRel)) : null;
  let copied = 0, adopted = 0, unchanged = 0, registered = 0;
  const failures = [];
  let sinceCheckpoint = 0;
  const checkpoint = () => { if (sinceCheckpoint) { writeDriveManifestAtomic(manifest); sinceCheckpoint = 0; } };
  const record = (r, h, extra) => {
    manifest.entries[r.rel] = sanitizeDriveEntry({
      group: r.group.id, vaultPath: extra.vaultPath, sha256: h.sha256, md5: h.md5, bytes: h.bytes,
      regenerable: Boolean(r.group.regenerable), syncedAt: new Date().toISOString(), verifiedAt: new Date().toISOString(),
      ...(extra.adopted || manifest.entries[r.rel]?.adopted ? { adopted: true } : {}),
      ...(extra.dims || {}),
      ...(extra.driveFileId ? { driveFileId: extra.driveFileId } : {}),
    });
    sinceCheckpoint++;
    if (sinceCheckpoint >= 50) { checkpoint(); console.log('  ... ' + (copied + adopted + unchanged + registered) + '/' + rows.length + '（台帳へ中間保存）'); }
  };

  async function processOne(r) {
    // 期待値（sha256/bytes）。ローカル源は実測、R2 源は R2 台帳の値。
    let expected;
    if (r.source === 'vault' && cloudForVault) {
      // --from-vault --cloud: マウントを読まず Drive API のハッシュで登録する（クラウドにしか無いファイルの取り寄せはタイムアウトしうる）
      const c = cloudForVault.get(toVaultRel(r.vaultRel));
      if (!c?.sha256) { failures.push({ rel: r.rel, stage: 'cloud', msg: 'Drive API に sha256 が無い（' + r.vaultRel + '）' }); return; }
      expected = { sha256: c.sha256, md5: c.md5, bytes: c.size, driveFileId: c.id };
    } else if (r.source === 'local' || r.source === 'vault') {
      // マウントの読みは 1 件ずつ失敗しうる（クラウドにしか無いファイルの取り寄せのタイムアウト）。全体を止めず失敗として数える
      try { expected = await realBytesAndHashes(r.abs); }
      catch (e) { failures.push({ rel: r.rel, stage: 'read', msg: String(e.code || e.message).slice(0, 120) }); return; }
    } else expected = { sha256: r.r2.sha256, bytes: r.r2.bytes };

    const cur = manifest.entries[r.rel];
    const conflict = immutableConflict(r.group, r.rel, expected.sha256, cur);
    if (conflict) { failures.push({ rel: r.rel, stage: 'immutable', msg: conflict }); return; }
    if (!FORCE && cur && cur.sha256 === expected.sha256 && existsSync(vaultAbsFor(mount.root, cur.vaultPath))) { unchanged++; return; }
    if (cur?.adopted && expected.sha256 !== cur.sha256) throw new Error(r.rel + ': 正本への別名参照から内容を変更できない。正本キーを使うこと');

    // --from-vault: 読んだ実体そのものを登録する（vault へは書かない・同じ原本を 2 度読まない）
    if (r.source === 'vault') {
      if (toVaultRel(vaultAbsFor(mount.root, r.vaultRel)) !== toVaultRel(r.abs)) {
        failures.push({ rel: r.rel, stage: 'plan', msg: '台帳のキーから導いた vault パスが実体と違う: ' + r.vaultRel });
        return;
      }
      record(r, expected, { vaultPath: r.vaultRel, dims: null, ...(expected.driveFileId ? { driveFileId: expected.driveFileId } : {}) });
      registered++;
      return;
    }

    // dedupe: 同じ sha256 が vault のどこかに既にあれば、コピーせずその場所を採用する
    if (dedupeIndex && dedupeIndex.has(expected.sha256)) {
      const existing = dedupeIndex.get(expected.sha256);
      const h = await realBytesAndHashes(vaultAbsFor(mount.root, existing));
      if (h.sha256 === expected.sha256) {
        record(r, h, { vaultPath: existing, adopted: true, dims: r.source === 'local' ? imageSize(r.abs) : null });
        adopted++;
        return;
      }
    }

    const dst = vaultAbsFor(mount.root, r.vaultRel);
    // 既に同じものが置いてあれば書き直さない
    if (existsSync(dst)) {
      const h = await realBytesAndHashes(dst);
      if (h.sha256 === expected.sha256 && h.bytes === expected.bytes) {
        record(r, h, { vaultPath: r.vaultRel, dims: r.source === 'local' ? imageSize(r.abs) : imageSize(dst) });
        unchanged++;
        return;
      }
      if (r.group?.immutable) { failures.push({ rel: r.rel, stage: 'immutable', msg: 'vault に別の中身がある。書き換えない group なので上書きしない' }); return; }
    }

    mkdirSync(dirname(dst), { recursive: true });
    const tmp = dst + '.tmp';
    try {
      if (r.source === 'local') {
        await pipeline(createReadStream(r.abs), createWriteStream(tmp));
      } else {
        const got = await s3.send(new GetObjectCommand({ Bucket: r.r2.bucketName, Key: r.r2.key }));
        await pipeline(got.Body, createWriteStream(tmp));
      }
    } catch (e) {
      try { unlinkSync(tmp); } catch { /* 無ければよい */ }
      failures.push({ rel: r.rel, stage: 'copy', msg: String(e.name || e.message).slice(0, 120) });
      return;
    }
    // 書いたものを読み直して照合。一致しなければ正しい名前で置かない。
    const h = await realBytesAndHashes(tmp);
    if (h.sha256 !== expected.sha256 || h.bytes !== expected.bytes) {
      try { unlinkSync(tmp); } catch { /* */ }
      failures.push({ rel: r.rel, stage: 'sha256', msg: 'expected ' + expected.sha256.slice(0, 12) + '/' + expected.bytes + ' != vault ' + h.sha256.slice(0, 12) + '/' + h.bytes });
      return;
    }
    renameSync(tmp, dst);
    record(r, h, { vaultPath: r.vaultRel, dims: imageSize(dst) });
    copied++;
  }

  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, rows.length) }, async () => {
    while (cursor < rows.length) await processOne(rows[cursor++]);
  }));
  checkpoint();
  const total = writeDriveManifestAtomic(manifest);

  console.log('\n[' + NAME + '] コピー ' + copied + ' / 既存採用(adopt) ' + adopted + ' / 変更なし ' + unchanged + (FROM_VAULT ? ' / vault から登録 ' + registered : '') + ' / 失敗 ' + failures.length + ' — 台帳 ' + total + ' エントリ');
  if (failures.length) {
    for (const f of failures.slice(0, 15)) console.error('  [' + f.stage + '] ' + f.rel + ' — ' + f.msg);
    if (failures.length > 15) console.error('  ... ほか ' + (failures.length - 15) + ' 件');
    console.error('  失敗したものは台帳に載せていない＝まだ vault に無い。ローカルも R2 も消さないこと。');
    process.exit(1);
  }
  if (FROM_VAULT) {
    console.log('  ✓ vault の実体を読んで sha256 を台帳へ登録した（vault へは書いていない）。');
    return;
  }
  console.log('  ✓ 全件が vault 側の読み直しで sha256 一致。');
  console.log('  次: R2 側を消す前に `--verify --cloud`（Drive API の md5 照合）を通すこと。マウントへ書けた＝クラウドに上がった、ではない。');
}

// ------------------------------------------------------------------ cloud（Drive API のハッシュ）

/**
 * rclone で Drive API 側のハッシュ（md5・sha256）・サイズ・ファイル ID を取る。vault 相対パス → 値。
 * vaultPaths の先頭 2 階層ごとに 1 回 lsjson する。rclone・リモートが無ければ fail-closed（die）。
 */
function cloudHashes(cfg, vaultPaths) {
  const remote = cfg.cloud?.rcloneRemote;
  const remoteRoot = cfg.cloud?.remoteRoot;
  const which = spawnSync('rclone', ['version'], { encoding: 'utf-8' });
  if (which.status !== 0) die('--cloud には rclone が要る（brew install rclone）。照合できないので exit 1。');
  const remotes = spawnSync('rclone', ['listremotes'], { encoding: 'utf-8' }).stdout || '';
  if (!remotes.split('\n').includes(remote + ':')) {
    die('rclone リモート "' + remote + '" が未設定。`rclone config` で Google Drive バックエンドを ' + remote + ' の名で作る（ブラウザ OAuth・1 回）。未設定のまま R2 側を消してはいけない。');
  }
  const out = new Map();
  const dirs = [...new Set(vaultPaths.map((v) => toVaultRel(v).split('/').slice(0, 2).join('/')))];
  for (const d of dirs) {
    const r = spawnSync('rclone', ['lsjson', '--hash', '--recursive', '--files-only', remote + ':' + remoteRoot + '/' + d], { encoding: 'utf-8', maxBuffer: 512 * 1024 * 1024 });
    if (r.status !== 0) die('rclone lsjson が失敗: ' + d + ' — ' + String(r.stderr).slice(0, 200));
    for (const o of JSON.parse(r.stdout || '[]')) {
      const md5 = o.Hashes?.md5 || o.Hashes?.MD5;
      if (md5) out.set(toVaultRel(d + '/' + o.Path), { md5, sha256: o.Hashes?.sha256 || o.Hashes?.SHA256 || null, size: o.Size, id: o.ID });
    }
    console.log('  cloud: ' + d + ' — ' + out.size + ' オブジェクトのハッシュを取得（累計）');
  }
  return out;
}

// ------------------------------------------------------------------ verify（local ↔ 台帳 ↔ vault [↔ cloud]）

async function verify(cfg, group, mount, manifest) {
  let entries = Object.entries(manifest.entries || {});
  if (group) entries = entries.filter(([, e]) => e.group === group.id);
  if (PATH_PREFIX) entries = entries.filter(([k]) => k.startsWith(toVaultRel(PATH_PREFIX)));
  if (PATHS_FILE) {
    const listed = new Set(readFileSync(PATHS_FILE, 'utf8').split('\n').map((line) => line.trim()).filter(Boolean));
    entries = entries.filter(([k]) => listed.has(k));
  }
  if (entries.length === 0) die('台帳に該当エントリが 0 件（台帳全体 ' + Object.keys(manifest.entries || {}).length + ' 件）。検査不成立。');
  if (!mount.root) die('vault のマウントが無いので照合できない（「異常なし」ではない）。' + mount.reason);

  console.log('[' + NAME + ' --verify] 対象 ' + entries.length + ' 件 / mount=' + mount.root + (DEEP ? ' / 全件' : ' / サンプル約 ' + SAMPLE + ' 件（全件は --deep）') + (CLOUD ? ' / cloud md5 照合あり' : ''));

  // cloud: rclone で Drive API 側のハッシュを取る。無ければ fail-closed。
  const cloudMd5 = CLOUD ? cloudHashes(cfg, entries.map(([, e]) => e.vaultPath)) : null;

  const step = DEEP ? 1 : Math.max(1, Math.floor(entries.length / SAMPLE));
  const ok = [];
  const bad = [];
  const cloudIds = new Map();
  let hashed = 0;
  for (let i = 0; i < entries.length; i++) {
    const [rel, e] = entries[i];
    const abs = vaultAbsFor(mount.root, e.vaultPath);
    if (!existsSync(abs)) { bad.push([rel, 'vault に無い: ' + e.vaultPath]); continue; }
    if (cloudMd5) {
      const c = cloudMd5.get(toVaultRel(e.vaultPath));
      if (!c) { bad.push([rel, 'クラウド側に無い（まだ同期されていない）: ' + e.vaultPath]); continue; }
      if (c.md5 !== e.md5) { bad.push([rel, 'クラウド側の md5 が台帳と違う']); continue; }
      if (c.size !== e.bytes) { bad.push([rel, 'クラウド側の bytes が台帳と違う']); continue; }
      if (c.id) cloudIds.set(rel, c.id);
    }
    if (i % step === 0) {
      hashed++;
      const h = await realBytesAndHashes(abs);
      if (h.sha256 !== e.sha256 || h.bytes !== e.bytes) { bad.push([rel, 'vault の実体が台帳と違う']); continue; }
      const local = join(REPO_ROOT, rel);
      if (existsSync(local)) {
        const l = await realBytesAndHashes(local);
        if (l.sha256 !== e.sha256) { bad.push([rel, 'ローカル実体が台帳と違う（作り直したものが vault へ反映されていない）']); continue; }
      }
    }
    ok.push(rel);
  }
  console.log('  存在確認 ' + entries.length + ' 件 / sha256 実照合 ' + hashed + ' 件' + (cloudMd5 ? ' / cloud md5 照合 ' + entries.length + ' 件' : '') + ' / 不一致 ' + bad.length);
  for (const [p, why] of bad.slice(0, 15)) console.error('    ' + why + ' — ' + p);
  if (bad.length > 15) console.error('    ... ほか ' + (bad.length - 15) + ' 件');
  if (OUT_LIST) { writeFileSync(OUT_LIST, ok.join('\n') + '\n'); console.log('  一致した一覧 → ' + OUT_LIST); }
  if (bad.length) { console.error('[' + NAME + ' --verify] FAIL: 1 件でも欠けたら R2 側の削除もローカル削除もしない。'); process.exit(1); }
  console.log('[' + NAME + ' --verify] ✓ ' + (cloudMd5 ? '台帳・vault・クラウドの 3 者が一致' : '台帳と vault が一致（クラウド到達は --cloud で確認）'));
  // Drive のファイル ID は、全件の sha256 を vault で照合し（--deep）、クラウドの md5・bytes も一致した行にだけ書く
  if (COMMIT && cloudMd5 && DEEP) {
    const now = new Date().toISOString();
    let recorded = 0;
    for (const [rel, id] of cloudIds) {
      const e = manifest.entries[rel];
      if (e.driveFileId && e.driveFileId !== id) { console.error('    Drive のファイル ID が台帳と違う（書き換えない）: ' + rel); process.exitCode = 1; continue; }
      e.driveFileId = id;
      e.verifiedAt = now;
      recorded++;
    }
    writeDriveManifestAtomic(manifest);
    console.log('  Drive のファイル ID と verifiedAt を ' + recorded + ' 件書いた（台帳）');
  } else if (COMMIT) {
    console.log('  --commit は --deep --cloud と一緒のときだけ台帳に書く（今回は書いていない）');
  }
}

// ------------------------------------------------------------------ pull（vault → repo）

// 一時的な読み出し失敗（errno -11・ETIMEDOUT など）は、間をあけて読み直す（DN-0567・判定は lib/transient-read-error.mjs）。
const PULL_READ_ATTEMPTS = 3;
const PULL_RETRY_WAIT_MS = 20000;

async function pull(cfg, group, mount, manifest) {
  let entries = Object.entries(manifest.entries || {});
  if (group) entries = entries.filter(([, e]) => e.group === group.id);
  if (PATH_PREFIX) entries = entries.filter(([k]) => k.startsWith(toVaultRel(PATH_PREFIX)));
  if (entries.length === 0) die('台帳に該当エントリが 0 件。検査不成立。');
  if (!mount.root) die('vault のマウントが無いので取り戻せない。' + mount.reason);
  // 取り戻しも既定は dry-run（DN-0631）。2026-10-10、網羅の詳細 52 件のつもりの --pull --path が
  // 書籍のページ画像まで 701 枚を取り寄せた。先に件数と合計サイズを見てから --commit で書く。
  console.log('[' + NAME + ' --pull] 対象 ' + entries.length + ' 件 / mode=' + (COMMIT ? 'PULL（手元へ書く）' : 'DRY-RUN'));
  let restored = 0, present = 0;
  const wouldPull = [];
  const failures = [];
  for (const [rel, e] of entries) {
    const dst = join(REPO_ROOT, rel);
    if (existsSync(dst)) {
      const l = await realBytesAndHashes(dst);
      if (l.sha256 === e.sha256) { present++; continue; }
    }
    if (!COMMIT) { wouldPull.push([rel, e]); continue; }
    const src = vaultAbsFor(mount.root, e.vaultPath);
    if (!existsSync(src)) { failures.push([rel, 'vault に無い: ' + e.vaultPath]); continue; }
    mkdirSync(dirname(dst), { recursive: true });
    const tmp = dst + '.tmp';
    let copyErr = null;
    for (let attempt = 1; attempt <= PULL_READ_ATTEMPTS; attempt++) {
      try { await pipeline(createReadStream(src), createWriteStream(tmp)); copyErr = null; break; }
      catch (err) {
        copyErr = err;
        try { unlinkSync(tmp); } catch { /* */ }
        if (!isTransientReadError(err) || attempt === PULL_READ_ATTEMPTS) break;
        console.log('  読み直し ' + attempt + '/' + (PULL_READ_ATTEMPTS - 1) + ' ' + rel + '（' + String(err.message).slice(0, 60) + '）');
        await sleep(PULL_RETRY_WAIT_MS * attempt);
      }
    }
    if (copyErr) { failures.push([rel, 'コピー失敗: ' + String(copyErr.message).slice(0, 80)]); continue; }
    const h = await realBytesAndHashes(tmp);
    if (h.sha256 !== e.sha256 || h.bytes !== e.bytes) { unlinkSync(tmp); failures.push([rel, 'vault の実体が台帳と違う（破損 or 差し替え）']); continue; }
    renameSync(tmp, dst);
    restored++;
  }
  if (!COMMIT) {
    const bytes = wouldPull.reduce((sum, [, e]) => sum + (e.bytes || 0), 0);
    for (const [rel, e] of wouldPull.slice(0, 20)) console.log('  would-pull ' + rel + ' ← ' + e.vaultPath);
    if (wouldPull.length > 20) console.log('  … ほか ' + (wouldPull.length - 20) + ' 件');
    console.log('[' + NAME + ' --pull] 取り戻す予定 ' + wouldPull.length + ' 件（' + (bytes / 1024 / 1024).toFixed(1) + ' MiB）/ 既に手元 ' + present);
    console.log('[' + NAME + ' --pull] DRY-RUN のため手元へは 1 バイトも書いていない。実行は --commit。');
    return;
  }
  console.log('[' + NAME + ' --pull] 取り戻し ' + restored + ' / 既に手元 ' + present + ' / 失敗 ' + failures.length);
  for (const [p, why] of failures.slice(0, 15)) console.error('    ' + why + ' — ' + p);
  if (failures.length) process.exit(1);
}

main().catch((e) => { console.error('[' + NAME + '] FAIL: ' + String(e.message || e).slice(0, 300)); process.exit(1); });
