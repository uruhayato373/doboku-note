#!/usr/bin/env node
/**
 * disk-hygiene.mjs — ローカルディスクの再生成可能な滞留物を集めて、ガード付きで消す。
 * ---------------------------------------------------------------------------
 * 背景と方針は scripts/lib/disk-hygiene.mjs の冒頭と
 * .claude/knowledge/reference/disk-hygiene.md を見る。ここは probe（実測）と削除だけを持つ。
 *
 * 使い方:
 *   node scripts/local/disk-hygiene.mjs --dry-run   # 何を消すかとガード理由を出す（削除しない）
 *   node scripts/local/disk-hygiene.mjs --fix       # 実際に消す（launchd が日次で叩く）
 *   node scripts/local/disk-hygiene.mjs --json      # collect() の結果を JSON で
 *
 * 契約:
 *   - 引数なし / --dry-run は**副作用ゼロ**。削除は --fix のときだけ。
 *   - 消すのは再生成できるものだけ。reportOnly の履歴は容量を測るだけ。
 *   - --fix が全項目を例外なく終えたときだけ stamp を書く（検査側が「掃除が止まった」を見る）。
 * ---------------------------------------------------------------------------
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, rmdirSync, statSync, statfsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, relative, dirname } from 'node:path';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { cleanMain } from './local-resource-clean.mjs';
import { resolveAuthRoot } from '../lib/playwright-auth-profile.mjs';
import { listProcesses } from '../lib/process-list.mjs';
import {
  automationFreshness,
  bytesHuman,
  classifyWorktree,
  claudeProjectKey,
  evaluateClaudeSettings,
  evaluateFreeSpace,
  itemsForPlatform,
  parseCleanupPeriodDays,
  parseWorktreeList,
  referencedNpxIds,
  resolvePlatformPath,
  selectStaleDirs,
  selectUnusedChromeClones,
  worktreePlacement,
} from '../lib/disk-hygiene.mjs';
import { escapeRegExp } from '../lib/regexp-escape.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { sha256File } from '../lib/asset-storage.mjs';
import { KINDLE_DIST_DIR } from '../lib/kindle-catalog.mjs';
import { canPruneDistFile, classifyDistFile, selectKindleWork } from '../lib/kindle-dist-cache.mjs';
import { manifestEntriesCached } from '../lib/r2-object.mjs';
import { loadDriveConfig, loadDriveManifest, toVaultRel, vaultRelFor } from '../lib/drive-vault.mjs';
import { loadRegistry } from '../lib/content-registry.mjs';
import { listFiles } from '../lib/fs-walk.mjs';
import { finishedWorks, selectAudioChunkDirs, selectVerifiedPrune } from '../lib/local-media-prune.mjs';

const HOME = homedir();
const CONFIG_PATH = join(REPO_ROOT, datasetPath('config.disk-hygiene'));

export function loadConfig(path = CONFIG_PATH) {
  return JSON.parse(readFileSync(path, 'utf-8'));
}

/** Playwright の auth root（測れなければ null。$AUTH_ROOT を使う項目は「この OS に無い」扱いになる）。 */
function safeAuthRoot() {
  try {
    return resolveAuthRoot();
  } catch {
    return null;
  }
}

/**
 * 設定のパス値を今の OS 向けに解決する。文字列 / OS 別オブジェクト / `~/` / `$AUTH_ROOT` を受ける。
 * null は「この OS では該当なし」。
 */
function expandPath(value, platform = process.platform, authRoot = safeAuthRoot()) {
  return resolvePlatformPath(value, { platform, home: HOME, authRoot });
}

/**
 * パス中の `*` を含むセグメントを実在ディレクトリで展開する（MSIX の `OpenAI.Codex_<hash>` のように
 * 末尾ハッシュが環境で変わる置き場のため）。`*` が無ければそのまま 1 件。存在しないものは返さない。
 */
function expandStarSegments(path) {
  if (!path) return [];
  if (!path.includes('*')) return existsSync(path) ? [path] : [];
  const sep = path.includes('\\') ? '\\' : '/';
  const parts = path.split(/[\\/]/);
  const starIdx = parts.findIndex((p) => p.includes('*'));
  const parent = parts.slice(0, starIdx).join(sep);
  const escaped = parts[starIdx].split('*').map((x) => escapeRegExp(x));
  const re = new RegExp(`^${escaped.join('.*')}$`, 'i');
  const rest = parts.slice(starIdx + 1).join(sep);
  return listDirs(parent)
    .filter((d) => re.test(d.split(/[\\/]/).pop()))
    .flatMap((d) => expandStarSegments(rest ? `${d}${sep}${rest}` : d));
}

// --- 実測ヘルパ（失敗は例外にせず null / 空を返す。掃除で作業を止めない）-------------

function run(cmd, args, { cwd = REPO_ROOT, timeout = 15_000 } = {}) {
  try {
    // Windows の npm は npm.cmd で、Node 20.12+ は .cmd を shell 無しで spawn できない（EINVAL）。
    const shell = process.platform === 'win32' && cmd === 'npm';
    const r = spawnSync(cmd, args, { cwd, timeout, encoding: 'utf-8', maxBuffer: 32 * 1024 * 1024, shell, windowsHide: true });
    if (r.error || r.status !== 0) return { ok: false, stdout: r.stdout || '', stderr: r.stderr || '' };
    return { ok: true, stdout: r.stdout || '', stderr: r.stderr || '' };
  } catch {
    return { ok: false, stdout: '', stderr: '' };
  }
}

/** ディレクトリの実容量。du が無い環境（Windows）は Node で歩く。測れないときは null（0 と言わない）。 */
function dirBytes(path) {
  if (!existsSync(path)) return null;
  if (process.platform !== 'win32') {
    const r = run('du', ['-sk', path], { cwd: HOME, timeout: 120_000 });
    if (r.ok) {
      const kb = Number(String(r.stdout).trim().split(/\s+/)[0]);
      if (Number.isFinite(kb)) return kb * 1024;
    }
  }
  return dirBytesNative(path);
}

function dirBytesNative(path) {
  let total = 0;
  const stack = [path];
  try {
    while (stack.length) {
      const dir = stack.pop();
      let entries;
      try {
        entries = readdirSync(dir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const e of entries) {
        const p = join(dir, e.name);
        if (e.isDirectory()) stack.push(p);
        else if (e.isFile()) {
          try {
            total += statSync(p).size;
          } catch {}
        }
      }
    }
    return total;
  } catch {
    return null;
  }
}

function mtimeOf(path) {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return null;
  }
}

/** サブツリーの最新 mtime（浅く再帰・上限付き）。 */
function newestMtime(path, depth = 3) {
  let newest = mtimeOf(path);
  if (depth <= 0) return newest;
  let entries;
  try {
    entries = readdirSync(path, { withFileTypes: true });
  } catch {
    return newest;
  }
  for (const e of entries.slice(0, 500)) {
    const p = join(path, e.name);
    const m = e.isDirectory() ? newestMtime(p, depth - 1) : mtimeOf(p);
    if (Number.isFinite(m) && (!Number.isFinite(newest) || m > newest)) newest = m;
  }
  return newest;
}

function listDirs(root) {
  if (!existsSync(root)) return [];
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => join(root, e.name));
  } catch {
    return [];
  }
}

/** 稼働中プロセスの pid とコマンドライン（darwin/linux は ps、win32 は Win32_Process。失敗は null＝判定不能＝残す）。 */
function processLines(platform) {
  return listProcesses({ platform, timeout: 20_000 });
}

/**
 * 「どのプロセスがどこを cwd にしているか」を 1 回だけ引く。
 * lsof は Drive マウントがあると遅いので `-a -d cwd` に絞り、失敗したら null（＝判定不能＝残す）。
 * 2026-09-10: プロセス名だけで判定すると、別リポジトリの `next dev` や常駐 MCP を
 * 「このリポジトリが稼働中」と誤読して掃除が永久に走らなくなる。cwd で結び付ける。
 */
function cwdTable(platform, psRows) {
  if (platform === 'win32') return null;
  const r = run('lsof', ['-a', '-d', 'cwd', '-Fpn'], { cwd: HOME, timeout: 10_000 });
  if (!r.ok && !r.stdout) return null;
  // lsof の `c` はコマンド名が切り詰められる（node も claude も "node"）ので、
  // 判定に使えるのは pid だけ。フルコマンドは ps 側と pid で突き合わせる。
  const byPid = new Map((psRows || []).map((row) => [row.pid, row.command]));
  const rows = [];
  let pid = '';
  for (const line of r.stdout.split('\n')) {
    if (line.startsWith('p')) pid = line.slice(1);
    else if (line.startsWith('n')) rows.push({ pid, command: byPid.get(pid) || '', cwd: line.slice(1) });
  }
  return rows;
}

/** その path 配下を cwd にしているプロセスがあるか。table が無ければ 'unknown'（＝残す）。 */
function cwdInUse(table, path, { commandPattern = null } = {}) {
  if (!table) return 'unknown';
  return table.some(
    (row) =>
      (row.cwd === path || row.cwd.startsWith(`${path}/`)) &&
      (!commandPattern || commandPattern.test(row.command)),
  );
}

// --- collect ---------------------------------------------------------------

/**
 * 全項目を実測して items[] にする。副作用なし。
 * quick=true では du と lsof を使わず 1 秒未満で終える（フックから叩くため）。
 */
export function collect({ quick = false, config = loadConfig(), platform = process.platform, now = Date.now() } = {}) {
  const t = config.thresholds;
  const items = [];
  const psLines = quick ? null : processLines(platform);
  const psText = (psLines || []).map((r) => r.command).join('\n');
  const cwds = quick ? null : cwdTable(platform, psLines);

  // --- 空き容量 -----------------------------------------------------------
  let freeBytes = null;
  try {
    const s = statfsSync(REPO_ROOT);
    freeBytes = s.bavail * s.bsize;
  } catch {
    const r = run('df', ['-k', REPO_ROOT], { timeout: 10_000 });
    const kb = Number(String(r.stdout).split('\n')[1]?.trim().split(/\s+/)[3]);
    freeBytes = Number.isFinite(kb) ? kb * 1024 : null;
  }
  const free = evaluateFreeSpace({ freeBytes, warnBytes: t.freeWarnBytes, failBytes: t.freeFailBytes });
  items.push({
    id: 'free-space',
    status: free === 'ok' ? 'ok' : free === 'unknown' ? 'fail' : free,
    bytes: freeBytes,
    detail:
      free === 'unknown'
        ? '空き容量を測れなかった'
        : `空き ${bytesHuman(freeBytes)}（warn < ${bytesHuman(t.freeWarnBytes)} / fail < ${bytesHuman(t.freeFailBytes)}）`,
    actions: [],
  });

  // --- worktree（除去候補と置き場違反）------------------------------------
  const wtList = parseWorktreeList(run('git', ['worktree', 'list', '--porcelain']).stdout);
  const gitCommonDir = run('git', ['rev-parse', '--git-common-dir']).stdout.trim();
  // マージ済み判定は「base ref ごとに worktree の数だけ merge-base を spawn」すると遅い
  // （実測 16 回で 0.8 秒）。base ref 1 本につき 1 回 branch --merged を引いて集合にする。
  const mergedBranches = new Set();
  for (const ref of config.baseRefs) {
    const r = run('git', ['branch', '--merged', ref, '--format=%(refname)']);
    if (r.ok) for (const line of r.stdout.split('\n')) if (line.trim()) mergedBranches.add(line.trim());
  }
  const removable = [];
  const placementViolations = [];
  const wtNotes = [];
  // 置き場は本体のリポジトリ（worktree list の 1 件目）を基準に判定する。REPO_ROOT は実行した場所なので、
  // worktree の中から実行すると兄弟の worktree が「../x＝許可外」に見えた（2026-10-20 の誤検知・DN-0777）
  const mainRoot = wtList[0]?.path ?? REPO_ROOT;
  for (const [idx, wt] of wtList.entries()) {
    const isMain = idx === 0;
    const place = worktreePlacement(wt.path, {
      repoRoot: mainRoot,
      home: HOME,
      allowedRoots: config.allowedWorktreeRoots,
    });
    if (!isMain && !place.ok) placementViolations.push({ path: wt.path, reason: place.reason });

    if (isMain) continue;
    // ブランチ付きは集合引き（spawn ゼロ）。detached だけ merge-base に落とす。
    const merged = wt.branch
      ? mergedBranches.has(wt.branch)
      : config.baseRefs.some((ref) => run('git', ['merge-base', '--is-ancestor', wt.head || 'HEAD', ref]).ok);
    // git status は worktree 1 本あたり約 1 秒かかる（node_modules 込みの実測）。
    // quick はフックから毎回叩かれるので測らず、「候補」に留めて full 検査へ送る。
    const dirty =
      !quick && existsSync(wt.path)
        ? run('git', ['-C', wt.path, 'status', '--porcelain'], { cwd: wt.path }).stdout.split('\n').filter(Boolean)
        : [];
    const wtName = wt.path.split(/[\\/]/).pop();
    const adminDir = gitCommonDir ? join(gitCommonDir, 'worktrees', wtName) : null;
    const adminMtime = adminDir
      ? Math.max(mtimeOf(join(adminDir, 'HEAD')) || 0, mtimeOf(join(adminDir, 'index')) || 0)
      : 0;
    const recentlyActive = adminMtime > 0 && now - adminMtime < t.worktreeIdleHours * 3_600_000;
    const inUse = quick ? 'unknown' : cwdInUse(cwds, wt.path);
    const verdict = classifyWorktree(wt, {
      isMain,
      merged,
      dirtyPaths: dirty,
      locked: wt.locked,
      prunable: wt.prunable,
      recentlyActive,
      inUse,
    });
    // quick では inUse を測れないので、merged && clean && idle までを「候補」として数える。
    const isCandidate =
      verdict.decision === 'remove' || verdict.decision === 'prunable' ||
      (quick && verdict.decision === 'keep-unknown');
    if (isCandidate) removable.push({ path: wt.path, branch: wt.branch, decision: verdict.decision, reason: verdict.reason });
    wtNotes.push(`${relative(REPO_ROOT, wt.path) || wt.path}: ${verdict.decision}（${verdict.reason}）`);
  }
  items.push({
    id: 'worktrees',
    status: removable.length > 0 ? 'warn' : 'ok',
    bytes: quick ? null : removable.reduce((s, r) => s + (dirBytes(r.path) || 0), 0) || null,
    detail:
      removable.length > 0
        ? `除去できる worktree ${removable.length} 本 / 全 ${wtList.length - 1} 本（${wtNotes.join(' / ')}）`
        : `除去候補なし（全 ${Math.max(wtList.length - 1, 0)} 本）`,
    actions: removable.map((r) => ({ kind: 'worktree-remove', path: r.path, decision: r.decision, reason: r.reason })),
  });
  items.push({
    id: 'worktree-placement',
    status: placementViolations.length > 0 ? 'fail' : 'ok',
    bytes: null,
    detail:
      placementViolations.length > 0
        ? placementViolations
            .map((v) => `${relative(REPO_ROOT, v.path) || v.path}（${v.reason}）→ git worktree move <path> ~/.codex/worktrees/<name>`)
            .join(' / ')
        : `置き場違反なし（許可: ${config.allowedWorktreeRoots.join(' / ')}）`,
    actions: [],
  });

  // --- 会話ログの保持期間（リポジトリ外の設定なので検査だけ）---------------
  const settingsPath = expandPath(config.claudeSettingsPath);
  let days = null;
  try {
    days = parseCleanupPeriodDays(readFileSync(settingsPath, 'utf-8'));
  } catch {
    days = null;
  }
  const settings = evaluateClaudeSettings({ days, maxDays: t.claudeCleanupMaxDays });
  items.push({
    id: 'claude-settings',
    status: settings.ok ? 'ok' : 'fail',
    bytes: null,
    detail: `${settings.reason}（${settingsPath}）`,
    actions: [],
  });

  // --- 日次掃除が生きているか --------------------------------------------
  const stampPath = expandPath(config.stampPath);
  const fresh = automationFreshness({ stampMtimeMs: mtimeOf(stampPath), now, maxAgeDays: t.automationMaxAgeDays });
  items.push({
    id: 'automation',
    status: fresh.status === 'ok' ? 'ok' : 'fail',
    bytes: null,
    detail: fresh.reason,
    actions: [],
  });

  // quick は SessionStart / Stop フックから毎回叩かれるので、ここで打ち切る。
  // 以降の項目は du / npm spawn / サブツリー walk を伴い、フックに載せる速度では終わらない。
  // 「速いから省いた」ことが分かるよう、打ち切った項目は skipped として数に残す。
  if (quick) {
    for (const id of [
      'build-artifacts',
      'tmp-scratch',
      'playwright-cache',
      'codex-browser-cache',
      'sparkle-updates',
      'npm-cache',
      'npx-cache',
      'claude-workflow-transcripts',
      'kindle-dist-cache',
      'kindle-work',
      'content-media',
      'video-render',
      'audio-chunks',
    ]) {
      items.push({ id, status: 'skipped', bytes: null, detail: 'quick では未検査（npm run check-disk-hygiene で見る）', actions: [] });
    }
    return itemsForPlatform(items, platform);
  }

  // Daily and manual cleanup share scope, retention, locks and live-process guards.
  for (const [id, category] of [['build-artifacts', 'build'], ['tmp-scratch', 'scratch'], ['playwright-cache', 'browser-cache']]) {
    try {
      const report = cleanMain(['--category', category], { quiet: true });
      const eligible = report.rows.filter(row => row.eligible);
      items.push({ id, status: !report.complete ? 'warn' : eligible.length ? 'warn' : 'ok',
        bytes: report.rows.reduce((sum, row) => sum + row.bytes, 0),
        detail: `検査 ${report.rows.length} 件 / 整理候補 ${eligible.length} 件${report.complete ? '' : ' / 検査不成立'}`,
        actions: [{ kind: 'resources-clean', category, path: category }] });
    } catch (error) {
      items.push({ id, status: 'warn', bytes: null, detail: `検査不成立: ${error.message}`,
        actions: [{ kind: 'resources-clean', category, path: category }] });
    }
  }

  // --- Kindle の配布物のキャッシュ（正本は非公開 R2。R2 と同じか R2 が新しいものだけ消す）-----
  items.push(kindleDistCacheItem(t));
  // --- Kindle の作業ファイル（ビルドの作業フォルダ・KDP のログ・~/Downloads の写し）-----
  items.push(kindleWorkItem(t));
  // --- 動画の素材・描画の作業場（正本は Drive。クラウドで確かめ、公開が済んだ作品だけ）-----
  const finished = safeFinishedWorks();
  items.push(drivePruneItem({ id: 'content-media', dir: '.tmp/media', groupId: 'content-media', finished, t }));
  items.push(drivePruneItem({ id: 'video-render', dir: '.tmp/video-render', groupId: 'video-render-artifact', finished, t }));
  items.push(audioChunksItem(t));

  // --- ChatGPT/Codex アプリ内蔵ブラウザのキャッシュ（Windows・実測 330MB）-----
  // MSIX パッケージの LocalCache 配下。ChatGPT.exe が動いている間はファイルが開かれているので触らない。
  const codexRoots = expandStarSegments(expandPath(config.codexBrowserCacheRoot, platform));
  const chatgptRunning = /chatgpt\.exe/i.test(psText);
  const codexBytes = quick ? null : codexRoots.reduce((s, p) => s + (dirBytes(p) || 0), 0);
  const codexOver = !quick && !chatgptRunning && Number.isFinite(codexBytes) && codexBytes > t.codexBrowserCacheMaxBytes;
  items.push({
    id: 'codex-browser-cache',
    platform: ['win32'],
    status: codexOver ? 'warn' : 'ok',
    bytes: codexBytes || null,
    detail: chatgptRunning
      ? `ChatGPT 稼働中のため対象外（${bytesHuman(codexBytes || 0)}）`
      : codexRoots.length
        ? `${bytesHuman(codexBytes || 0)}（閾値 ${bytesHuman(t.codexBrowserCacheMaxBytes)}）`
        : 'ChatGPT/Codex アプリのキャッシュなし',
    actions: codexOver ? codexRoots.map((p) => ({ kind: 'rm', path: p, reason: 'Codex 内蔵ブラウザの HTTP キャッシュ（再生成可）', bytes: dirBytes(p) })) : [],
  });

  // --- Codex 自動更新の残骸（10 日で 4.6GB 溜まった実測）-------------------
  const sparkleRoot = expandPath(config.sparkleRoot);
  const sparkleEntries = listDirs(sparkleRoot).map((p) => ({ path: p, newestMtimeMs: mtimeOf(p) }));
  // Autoupdate ヘルパは常駐しているので、名前で見ると永久に掃除できない。
  // 実際にコマンドラインへ現れているサブディレクトリだけを使用中として除く。
  const sparkleInUse = new Set(sparkleEntries.filter((e) => psText.includes(e.path)).map((e) => e.path));
  const sparkle = selectStaleDirs(sparkleEntries, {
    now,
    maxAgeDays: t.sparkleMaxAgeDays,
    inUse: sparkleInUse,
  });
  const sparkleBytes = quick ? null : sparkle.remove.reduce((s, e) => s + (dirBytes(e.path) || 0), 0);
  items.push({
    id: 'sparkle-updates',
    platform: ['darwin'],
    status: sparkle.remove.length > 0 ? 'warn' : 'ok',
    bytes: sparkleBytes || null,
    detail: sparkle.remove.length
      ? `Codex 自動更新の残骸 ${sparkle.remove.length} 件（アプリの自動更新は設定不可・日次で有界にする）`
      : `残骸なし（使用中 ${sparkleInUse.size} 件は除外）`,
    actions: sparkle.remove.map((e) => ({ kind: 'rm', path: e.path, reason: 'Codex 自動更新のダウンロード残骸' })),
  });

  // --- Chrome の自己複製（DN-0630）-----------------------------------------
  // Chrome は起動のたびに $(dirname $TMPDIR)/X/com.google.Chrome.code_sign_clone/ へ 1.4 GB の複製を作り、終了後も残す。
  // Playwright で Chrome を起動する自動化（note・X・KDP・A8・GSC）でも 1 回ごとに増える。
  // ただし複製は APFS の clonefile（コピーオンライト）で、du では 1 個 1.4 GB に見えても実容量はアプリ本体と共有している
  // （2026-10-20 に 6 個・du 8.4 GB を消しても df の空きは変わらなかった）。容量の警告にはせず、数を有界に保つためだけに消す。
  // 動いている Chrome 本体の起動時刻と作成時刻が合う複製は使用中として残す。
  if (process.platform === 'darwin') {
    const cloneRoot = join(dirname(tmpdir()), 'X', 'com.google.Chrome.code_sign_clone');
    const clones = listDirs(cloneRoot).map((p) => {
      let birthMs = NaN;
      try { birthMs = statSync(p).birthtimeMs; } catch { /* 取れなければ残す */ }
      return { path: p, birthMs };
    });
    const psStart = run('ps', ['-axo', 'lstart=,command='], { timeout: 15_000 });
    const chromeStarts = psStart.ok
      ? psStart.stdout
          .split('\n')
          .filter((line) => /\/Google Chrome\.app\/Contents\/MacOS\/Google Chrome(\s|$)/.test(line))
          .map((line) => Date.parse(line.slice(0, 24).trim()))
          .filter(Number.isFinite)
      : null;
    const sel = selectUnusedChromeClones(clones, chromeStarts);
    const cloneBytes = quick ? null : sel.remove.reduce((n, c) => n + (dirBytes(c.path) || 0), 0);
    items.push({
      id: 'chrome-code-sign-clone',
      platform: ['darwin'],
      status: sel.undetermined ? 'warn' : 'ok',
      // du の値は共有分を含む見かけの大きさなので、空きの計算に使わない（bytes は出さない）
      bytes: null,
      detail: sel.undetermined
        ? `検査不成立: Chrome のプロセスを取れなかった（複製 ${clones.length} 個は消さない）`
        : `複製 ${clones.length} 個（使用中 ${sel.keep.length}・整理候補 ${sel.remove.length}${quick ? '' : `・見かけ ${bytesHuman(cloneBytes || 0)}／APFS の複製で実容量はほぼ共有`}）`,
      actions: sel.remove.map((c) => ({ kind: 'rm', path: c.path, reason: 'どの Chrome も使っていない自己複製（起動ごとに作られ終了後も残る）' })),
    });
  }

  // --- npm キャッシュ ------------------------------------------------------
  const npmCacheRoot = run('npm', ['config', 'get', 'cache'], { timeout: 20_000 }).stdout.trim() || join(HOME, '.npm');
  const cacacheDir = join(npmCacheRoot, '_cacache');
  // clean 直後は _cacache 自体が無い。「無い」は 0 であって「測れなかった」ではない。
  const cacacheBytes = quick ? null : existsSync(cacacheDir) ? dirBytes(cacacheDir) : 0;
  // `npm exec`（常駐 MCP）は永久に居るので除く。キャッシュ掃除と競合するのは install/ci だけ。
  const npmBusy = /npm (install|ci)\b/.test(psText);
  const npmOver = Number.isFinite(cacacheBytes) && cacacheBytes > t.npmCacheMaxBytes && !npmBusy;
  items.push({
    id: 'npm-cache',
    status: npmOver ? 'warn' : 'ok',
    bytes: cacacheBytes,
    detail: npmBusy
      ? 'npm 実行中のため対象外'
      : Number.isFinite(cacacheBytes)
        ? `_cacache ${bytesHuman(cacacheBytes)}（閾値 ${bytesHuman(t.npmCacheMaxBytes)}）`
        : '測れなかった',
    actions: npmOver ? [{ kind: 'npm-cache-clean', path: cacacheDir, reason: '閾値超（再ダウンロードで戻る）' }] : [],
  });

  const npxDir = join(npmCacheRoot, '_npx');
  const npxInUse = referencedNpxIds(psLines || [], npxDir);
  const npxEntries = listDirs(npxDir).map((p) => ({ path: p, newestMtimeMs: newestMtime(p, 1) }));
  const npxStale = selectStaleDirs(npxEntries, {
    now,
    maxAgeDays: t.npxMaxAgeDays,
    inUse: new Set([...npxInUse].map((id) => join(npxDir, id))),
  });
  const npxBytes = quick ? null : npxStale.remove.reduce((s, e) => s + (dirBytes(e.path) || 0), 0);
  items.push({
    id: 'npx-cache',
    status: npxStale.remove.length > 0 ? 'warn' : 'ok',
    bytes: npxBytes || null,
    detail: npxStale.remove.length
      ? `${t.npxMaxAgeDays} 日超の _npx ${npxStale.remove.length} 件（稼働中 ${npxInUse.size} 件は除外）`
      : `古い _npx なし（稼働中 ${npxInUse.size} 件）`,
    actions: npxStale.remove.map((e) => ({ kind: 'rm', path: e.path, reason: `${t.npxMaxAgeDays} 日超・未参照` })),
  });

  // --- Claude Workflow の子エージェント transcript（OCR で 1 セッション 3.1GB）
  const projectsRoot = expandPath(config.claudeProjectsRoot);
  const key = claudeProjectKey(REPO_ROOT);
  const wfEntries = [];
  for (const proj of listDirs(projectsRoot)) {
    if (!proj.endsWith(key)) continue;
    for (const session of listDirs(proj)) {
      const wfRoot = join(session, 'subagents', 'workflows');
      for (const runDir of listDirs(wfRoot)) wfEntries.push({ path: runDir, newestMtimeMs: newestMtime(runDir, 2) });
    }
  }
  const wfStale = selectStaleDirs(wfEntries, { now, maxAgeDays: t.workflowTranscriptMaxAgeDays });
  const wfBytes = quick ? null : wfStale.remove.reduce((s, e) => s + (dirBytes(e.path) || 0), 0);
  items.push({
    id: 'claude-workflow-transcripts',
    status: wfStale.remove.length > 0 ? 'warn' : 'ok',
    bytes: wfBytes || null,
    detail: wfStale.remove.length
      ? `${t.workflowTranscriptMaxAgeDays} 日超の Workflow 記録 ${wfStale.remove.length} 件（読んだ画像が丸ごと残る）`
      : `古い Workflow 記録なし（全 ${wfEntries.length} 件）`,
    actions: wfStale.remove.map((e) => ({ kind: 'rm', path: e.path, reason: `${t.workflowTranscriptMaxAgeDays} 日超の Workflow 記録` })),
  });

  // --- 履歴（報告のみ・消さない）-----------------------------------------
  if (!quick) {
    for (const entry of config.reportOnly) {
      const p = expandPath(entry.path);
      if (!existsSync(p)) continue;
      const bytes = statSync(p).isDirectory() ? dirBytes(p) : statSync(p).size;
      // warnBytes を持つ項目は、超えたら WARN（消すのは人。2026-09-17: Claude アプリの vm_bundles が 12GB に膨らみ
      // 空きを 26→5.5GB に落としたのに「報告のみ」で埋もれた再発防止）。
      const over = Number.isFinite(entry.warnBytes) && bytes > entry.warnBytes;
      items.push({
        id: `history:${entry.path.replace(/^~\//, '')}`,
        status: over ? 'warn' : 'ok',
        bytes,
        detail: over
          ? `${(entry.warnBytes / 1024 ** 3).toFixed(1)} GB 超（報告のみ・自動削除しない・人が棚卸し）: ${entry.note}`
          : `報告のみ（自動削除しない）: ${entry.note}`,
        actions: [],
      });
    }
  }

  if (!psLines?.length) {
    for (const item of items) item.actions = [];
    items.push({ id: 'process-inspection', status: 'fail', bytes: null, detail: 'プロセス取得不成立・削除を停止', actions: [{ kind: 'inspection-failed', path: 'processes' }] });
  }
  return itemsForPlatform(items, platform);
}

/** 手元の scripts/kindle-dist を R2 の manifest と比べ、消してよいものを actions にする。手元にしか無い版は WARN で残す。 */
function kindleDistCacheItem(t, nowMs = Date.now()) {
  let files = [];
  try { files = readdirSync(KINDLE_DIST_DIR).filter((f) => /\.(epub|jpg)$/.test(f)); } catch { /* 無ければ 0 件 */ }
  const entries = manifestEntriesCached();
  const actions = [];
  const keepLocalOnly = [];
  let bytes = 0;
  for (const f of files) {
    const abs = join(KINDLE_DIST_DIR, f);
    const st = statSync(abs);
    bytes += st.size;
    const kind = classifyDistFile({ localSha: sha256File(abs), localMtimeMs: st.mtimeMs, entry: entries[`scripts/kindle-dist/${f}`] });
    if (canPruneDistFile({ kind, localMtimeMs: st.mtimeMs, nowMs, minAgeDays: t.kindleDistMinAgeDays })) {
      actions.push({ kind: 'rm', path: abs, bytes: st.size, reason: kind === 'same' ? 'R2 と同じ版（R2 から取り直せる）' : '手元が R2 より古い版' });
    } else if (kind === 'local-newer' || kind === 'unknown' || kind === 'not-offloaded') keepLocalOnly.push(f);
  }
  return {
    id: 'kindle-dist-cache',
    status: keepLocalOnly.length ? 'warn' : 'ok',
    bytes,
    detail: `検査 ${files.length} 件 / 整理候補 ${actions.length} 件`
      + (keepLocalOnly.length ? ` / R2 に上がっていない手元の版 ${keepLocalOnly.length} 件（消さない。npm run check-kindle-dist-r2 で確かめて asset-offload で上げる）: ${keepLocalOnly.slice(0, 3).join(' ')}` : ''),
    actions,
  };
}

/** Kindle の作業ファイルで、kindleWorkMaxAgeDays を過ぎたもの。 */
function kindleWorkItem(t, nowMs = Date.now()) {
  const list = (where, root) => {
    try {
      return readdirSync(root).map((name) => ({ where, name, path: join(root, name), newestMtimeMs: newestMtime(join(root, name), 2) }));
    } catch { return []; }
  };
  const all = [...list('tmp', join(REPO_ROOT, '.tmp')), ...list('downloads', join(HOME, 'Downloads'))]
    .filter((e) => selectKindleWork([{ ...e, newestMtimeMs: 0 }], { nowMs, maxAgeDays: 0 }).length);
  const picked = selectKindleWork(all, { nowMs, maxAgeDays: t.kindleWorkMaxAgeDays });
  const actions = picked.map((e) => ({ kind: 'rm', path: e.path, bytes: dirBytes(e.path) || 0, reason: `Kindle の作業ファイル（${t.kindleWorkMaxAgeDays} 日超・正本は R2 と台帳）` }));
  return {
    id: 'kindle-work',
    status: 'ok',
    bytes: all.reduce((s, e) => s + (dirBytes(e.path) || 0), 0),
    detail: `検査 ${all.length} 件 / 整理候補 ${actions.length} 件`,
    actions,
  };
}

/** 公開がすべて済んだ作品（台帳を読めなければ空＝何も消さない）。 */
function safeFinishedWorks() {
  try { return finishedWorks(loadRegistry(REPO_ROOT).publications); } catch { return new Set(); }
}

/** Drive のクラウドの一覧（rclone）から、repo 相対パス → sha256 を引く関数を作る。取れなければ null。 */
function cloudShaLookup(group, driveEntries, driveConfig) {
  const remote = `${driveConfig.cloud.rcloneRemote}:${driveConfig.cloud.remoteRoot}/${group.vaultDir}`;
  const r = spawnSync('rclone', ['lsjson', '--hash', '--recursive', '--files-only', remote], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 300_000 });
  if (r.status !== 0) return null;
  const cloud = new Map(JSON.parse(r.stdout || '[]').map((x) => [x.Path.normalize('NFC'), x.Hashes?.sha256 ?? null]));
  return (rel) => {
    const e = driveEntries[rel];
    if (!e) return null;
    return cloud.get(toVaultRel(e.vaultPath ?? vaultRelFor(rel, group)).replace(`${group.vaultDir}/`, '')) ?? null;
  };
}

/** Drive に控えがあり、クラウドで sha256 を確かめられ、公開が済んだ作品のファイルを消す項目。 */
function drivePruneItem({ id, dir, groupId, finished, t, nowMs = Date.now() }) {
  const abs = join(REPO_ROOT, dir);
  if (!existsSync(abs)) return { id, status: 'ok', bytes: 0, detail: '検査 0 件（置き場が無い）', actions: [] };
  const locals = listFiles(abs).map((p) => {
    const st = statSync(p);
    return { rel: relative(REPO_ROOT, p).split('\\').join('/'), abs: p, bytes: st.size, mtimeMs: st.mtimeMs };
  });
  const bytes = locals.reduce((sum, f) => sum + f.bytes, 0);
  let driveConfig, driveEntries, group;
  try {
    driveConfig = loadDriveConfig();
    group = driveConfig.groups.find((g) => g.id === groupId);
    driveEntries = loadDriveManifest().entries ?? {};
  } catch (error) {
    return { id, status: 'warn', bytes, detail: `検査不成立: Drive の台帳を読めない（${error.message}）・何も消さない`, actions: [] };
  }
  const cloudSha = group && cloudShaLookup(group, driveEntries, driveConfig);
  if (!cloudSha) return { id, status: 'warn', bytes, detail: `検査 ${locals.length} 件 / 検査不成立: Drive のクラウドの一覧を取れない（rclone）・何も消さない`, actions: [] };
  const { prune, keep } = selectVerifiedPrune(locals, { driveEntries, cloudSha, finished, nowMs, minAgeDays: t.videoMediaMinAgeDays });
  const byRel = new Map(locals.map((f) => [f.rel, f]));
  const files = prune.map((rel) => byRel.get(rel));
  const freed = files.reduce((sum, f) => sum + f.bytes, 0);
  return {
    id,
    status: 'ok',
    bytes,
    detail: `検査 ${locals.length} 件 / 整理候補 ${files.length} 件（${bytesHuman(freed)}）/ 残す: ${Object.entries(keep).map(([k, n]) => `${k} ${n}`).join('・') || 'なし'}`,
    actions: files.length ? [{ kind: 'rm-files', path: dir, root: abs, files: files.map((f) => f.abs), bytes: freed, reason: `Drive のクラウドで sha256 一致・公開が済んだ作品・${t.videoMediaMinAgeDays} 日超（取り戻しは npm run media -- pull）` }] : [],
  };
}

/** 音声検査の細切れ（MP4 から作り直せる途中のファイル）。 */
function audioChunksItem(t, nowMs = Date.now()) {
  const root = join(REPO_ROOT, '.tmp/media');
  const dirs = [];
  for (const exam of listDirs(root)) for (const work of listDirs(exam)) {
    const p = join(work, 'work/factory/audio-chunks');
    if (existsSync(p)) dirs.push({ rel: relative(REPO_ROOT, p).split('\\').join('/'), path: p, newestMtimeMs: newestMtime(p, 1) });
  }
  const picked = selectAudioChunkDirs(dirs, { nowMs, minAgeDays: t.audioChunkMaxAgeDays });
  return {
    id: 'audio-chunks',
    status: 'ok',
    bytes: dirs.reduce((sum, d) => sum + (dirBytes(d.path) || 0), 0),
    detail: `検査 ${dirs.length} 件 / 整理候補 ${picked.length} 件`,
    actions: picked.map((d) => ({ kind: 'rm', path: d.path, bytes: dirBytes(d.path) || 0, reason: `音声検査の細切れ（${t.audioChunkMaxAgeDays} 日超・MP4 から作り直せる）` })),
  };
}

/** files を消したあと、root の下の空になったディレクトリを消す（root 自体は残す）。 */
function removeEmptyDirsUnder(root, dir = root) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) if (e.isDirectory()) removeEmptyDirsUnder(root, join(dir, e.name));
  if (dir !== root && readdirSync(dir).length === 0) rmdirSync(dir);
}

// --- fix -------------------------------------------------------------------

/**
 * items の actions を実行する。dryRun ならログだけ。
 * 1 件の失敗で全体を止めない（次回に持ち越す）。ok=false のときは stamp を書かない。
 */
export function applyFixes(items, { dryRun = true, log = console.log } = {}) {
  let removed = 0;
  let bytes = 0;
  let failures = 0;
  for (const item of items || []) {
    if (item.status === 'unsupported' || item.status === 'n/a') continue;
    for (const action of item.actions || []) {
      const label = `[disk-hygiene] ${item.id} ${action.kind} ${action.path}${action.bytes ? ` (${bytesHuman(action.bytes)})` : ''}`;
      if (dryRun) {
        log(`${label} — dry-run（理由: ${action.reason || ''}）`);
        continue;
      }
      try {
        if (action.kind === 'inspection-failed') throw new Error('process inspection unavailable');
        if (action.kind === 'rm') {
          rmSync(action.path, { recursive: true, force: true });
        } else if (action.kind === 'rm-files') {
          for (const f of action.files) rmSync(f, { force: true });
          removeEmptyDirsUnder(action.root);
          log(`${label} — ${action.files.length} 件削除`);
          removed += action.files.length;
          bytes += action.bytes || 0;
          continue;
        } else if (action.kind === 'worktree-remove') {
          // --force は使わない（untracked が残っていれば git が拒否する＝最後の砦）。
          const r =
            action.decision === 'prunable'
              ? run('git', ['worktree', 'prune'])
              : run('git', ['worktree', 'remove', action.path]);
          if (!r.ok) {
            failures += 1;
            log(`${label} — 見送り: git が拒否（${(r.stderr || '').trim().split('\n')[0]}）`);
            continue;
          }
          log(`${label} — 削除。ブランチは残っている（不要なら git branch -d ${action.branch || ''}）`);
          removed += 1;
          bytes += action.bytes || 0;
          continue;
        } else if (action.kind === 'resources-clean') {
          const res = cleanMain(['--category', action.category, '--commit'], { quiet: true });
          log(`${label} — ${res.deleted} 件削除（${bytesHuman(res.freedBytes)}）`);
          removed += res.deleted;
          bytes += res.freedBytes;
          if (!res.complete) failures += 1;
          continue;
        } else if (action.kind === 'npm-cache-clean') {
          const r = run('npm', ['cache', 'clean', '--force'], { timeout: 300_000 });
          if (!r.ok) {
            failures += 1;
            log(`${label} — 見送り: npm cache clean 失敗`);
            continue;
          }
        }
        log(`${label} — 削除`);
        removed += 1;
        bytes += action.bytes || 0;
      } catch (e) {
        failures += 1;
        log(`${label} — 見送り: ${e.message}`);
      }
    }
  }
  return { removed, bytes, failures, ok: failures === 0 };
}

// --- CLI -------------------------------------------------------------------

const isMain = isCliEntry(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const fix = argv.includes('--fix');
  const jsonOut = argv.includes('--json');
  const config = loadConfig();
  const items = collect({ quick: false, config });

  if (jsonOut) {
    console.log(JSON.stringify({ items }, null, 2));
    process.exit(0);
  }

  const res = applyFixes(items, { dryRun: !fix });
  const mode = fix ? '削除' : 'dry-run';
  console.log(
    `[disk-hygiene] ${mode}: ${res.removed} 件 / ${bytesHuman(res.bytes)}` +
      (res.failures ? ` / 見送り ${res.failures} 件` : ''),
  );

  if (fix && res.ok) {
    // 「掃除が止まっていること」を検査側が検知できるよう、完走したときだけ更新する。
    const stampPath = expandPath(config.stampPath);
    try {
      mkdirSync(dirname(stampPath), { recursive: true });
      writeFileSync(stampPath, `${new Date().toISOString()} removed=${res.removed} bytes=${res.bytes}\n`);
    } catch (e) {
      console.log(`[disk-hygiene] ⚠ stamp を書けなかった: ${e.message}`);
    }
  }
  process.exit(fix && !res.ok ? 1 : 0);
}
