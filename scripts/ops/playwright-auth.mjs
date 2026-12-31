#!/usr/bin/env node
/**
 * Windows・Mac共通のPlaywright認証profile診断・login・status・安全移行CLI。
 * npm run auth:status -- --all — ログインの状態・資格情報（キーチェーン、stats47 と共用の項目を含む）の有無・自動の入り直しの可否・最後の結果・失敗印を 1 コマンドで答える。
 *   grep や security で即席に調べて「キーチェーン未登録」と誤らない。値は出さない。エージェントのセッションで見つからないときは「無し」でなく「未確認」。
 */
// npm run auth:migrate — 旧置き場のプロファイルを新 root へコピー（既定 dry-run・--commit。Cookie が最新の候補を選び、キャッシュは運ばない）
// npm run auth:doctor — Playwright auth root の診断（Windows は旧 %LOCALAPPDATA% と Codex(MSIX) サンドボックスの取り残しも警告）
import {
  accessSync,
  constants,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statfsSync,
} from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { hostname } from 'node:os';
import {
  PROFILE_CACHE_SUBDIRS,
  ensureAuthDirectories,
  legacyWindowsAuthRoots,
  loadAuthRegistry,
  redactAuthDiagnostic,
  resolveAuthRoot,
  resolveLockPath,
  resolveMetadataPath,
  resolveProfileDir,
  resolveStatePath,
  validateAuthRoot,
} from '../lib/playwright-auth-profile.mjs';
import { acquireAuthLock, readAuthLock, withAuthLock } from '../lib/playwright-auth-lock.mjs';
import { captureAuthSnapshot, classifyAuthSnapshot, loadAuthAdapter, pollAuthStatus } from '../lib/playwright-auth-adapters.mjs';
import { mergeLeanOptions } from '../lib/playwright-launch.mjs';
import { canLeaveLoginPage, hostsOf } from '../lib/login-wait.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { escapeRegExp } from '../lib/regexp-escape.mjs';

import { managedByStats, refreshShared } from '../lib/shared-asp-login.mjs';
import { importSharedState, recordAuthStatus } from '../lib/auth-session-refresh.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { resumeAfterLogin } from '../lib/auth-resume.mjs';
import { authStatusExtras } from '../lib/auth-status-view.mjs';

export { REPO_ROOT };

const HELP = `Playwright auth CLI

Usage:
  npm run auth:paths -- [--service <id>] [--json]
  npm run auth:doctor -- [--service <id>] [--json]
  npm run auth:login -- --service <id> [--json] [--timeout-ms <ms>]
  npm run auth:status -- (--service <id>|--all) [--json]
  npm run auth:migrate -- --service <id> [--commit] [--json]

Rules:
  login は headed・人間入力のみ。status はread-only。migrateは既定dry-runでsourceを削除しない。
  password/Cookie/token/2FAを引数・出力・Gitへ保存しない。
  CI はログインしない（AUTH_CI_NO_LOGIN）。ログインを要る取得は土曜の Mac 収集（weekly-collect）だけ。`;

function valueAfter(argv, flag) {
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : null;
}

const VALUE_FLAGS = ['--service', '--timeout-ms'];

export function parseAuthArgs(argv) {
  const command = argv[0] && !argv[0].startsWith('-') ? argv[0] : 'help';
  const rest = argv.slice(command === 'help' ? 0 : 1);
  const positional = rest.filter((arg, index) => !arg.startsWith('-') && !VALUE_FLAGS.includes(rest[index - 1]));
  return {
    command,
    service: valueAfter(rest, '--service') ?? positional[0] ?? null,
    all: rest.includes('--all'),
    commit: rest.includes('--commit'),
    json: rest.includes('--json'),
    help: rest.includes('--help') || rest.includes('-h') || command === 'help',
    timeoutMs: Number(valueAfter(rest, '--timeout-ms') ?? 600000),
  };
}

function authOptions(context = {}) {
  const repoRoot = context.repoRoot ?? REPO_ROOT;
  return {
    cwd: repoRoot,
    repoRoot,
    env: context.env ?? process.env,
    homeDir: context.homeDir,
    overrideRoot: context.overrideRoot,
    // 未指定なら env から CI を自動検出する（CI では resolver が AUTH_CI_NO_LOGIN で拒否する）
    isCI: context.isCI,
  };
}

function serviceIds(context = {}, selected = null) {
  const repoRoot = context.repoRoot ?? REPO_ROOT;
  const ids = Object.keys(loadAuthRegistry({ cwd: repoRoot }).services);
  if (!selected) return ids;
  if (!ids.includes(selected)) throw new Error(`未知のservice: ${selected}`);
  return [selected];
}

export function inspectPaths(context = {}, selected = null) {
  const options = authOptions(context);
  const root = resolveAuthRoot(options);
  const validation = validateAuthRoot(root, options);
  const services = serviceIds(context, selected).map((service) => ({
    service,
    profilePath: resolveProfileDir(service, options),
    statePath: resolveStatePath(service, options),
    lockPath: resolveLockPath(service, options),
    metadataPath: resolveMetadataPath(service, options),
  }));
  return { ok: validation.ok, command: 'paths', authRoot: root, validation, services };
}

function existingAncestor(path) {
  let cursor = path;
  while (!existsSync(cursor) && dirname(cursor) !== cursor) cursor = dirname(cursor);
  return cursor;
}

function pathSize(path) {
  if (!existsSync(path)) return 0;
  const stat = lstatSync(path);
  if (!stat.isDirectory()) return stat.size;
  return readdirSync(path).reduce((sum, entry) => sum + pathSize(join(path, entry)), 0);
}

function isNonEmpty(path) {
  if (!existsSync(path)) return false;
  return lstatSync(path).isDirectory() ? readdirSync(path).length > 0 : true;
}

function hasBrowserLock(profilePath) {
  return ['SingletonLock', 'SingletonSocket', 'SingletonCookie'].some((name) => {
    try { lstatSync(join(profilePath, name)); return true; } catch { return false; }
  });
}

function legacyPaths(repoRoot, entry) {
  const legacyRoot = join(repoRoot, '.local');
  return {
    label: 'repo .local',
    profilePath: join(legacyRoot, entry.profileDirName),
    statePath: entry.stateFileName ? join(legacyRoot, entry.stateFileName) : null,
  };
}

/** パス中の `*` セグメントを実在ディレクトリで展開する（無ければ空）。 */
function expandStar(path) {
  if (!path.includes('*')) return existsSync(path) ? [path] : [];
  const parts = path.split(/[\\/]/);
  const i = parts.findIndex((p) => p.includes('*'));
  const parent = parts.slice(0, i).join(sep);
  const escaped = parts[i].split('*').map((x) => escapeRegExp(x));
  const re = new RegExp('^' + escaped.join('.*') + '$', 'i');
  let names = [];
  try {
    names = readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory() && re.test(e.name)).map((e) => e.name);
  } catch {
    return [];
  }
  const rest = parts.slice(i + 1).join(sep);
  return names.flatMap((n) => expandStar(rest ? join(parent, n, rest) : join(parent, n)));
}

/**
 * 移行元の候補を順に返す。repo `.local`（全 OS）→ Windows は旧既定 %LOCALAPPDATA% と
 * Codex（MSIX）の仮想化先。現在の auth root と同じ場所は候補から外す。
 */
function legacyCandidates(context, entry) {
  const repoRoot = context.repoRoot ?? REPO_ROOT;
  const options = authOptions(context);
  const out = [legacyPaths(repoRoot, entry)];
  const platform = context.platform ?? process.platform;
  if (platform === 'win32') {
    const currentRoot = resolveAuthRoot(options).toLowerCase();
    const homeDir = options.homeDir ?? process.env.USERPROFILE ?? process.env.HOME;
    for (const pattern of legacyWindowsAuthRoots({ env: options.env, homeDir })) {
      for (const root of expandStar(pattern)) {
        if (root.toLowerCase() === currentRoot) continue;
        out.push({
          label: /[\\/]Packages[\\/]/i.test(root) ? 'Codex (MSIX) sandbox' : 'legacy %LOCALAPPDATA%',
          profilePath: join(root, 'profiles', entry.profileDirName),
          statePath: entry.stateFileName ? join(root, 'states', entry.stateFileName) : null,
        });
      }
    }
  }
  return out;
}

const sourceHasData = (c) => existsSync(c.profilePath) || Boolean(c.statePath && existsSync(c.statePath));

/** ログイン実体の新しさ（Cookie DB の mtime。無ければ profile ディレクトリ）。候補が複数あるとき最新を運ぶ。 */
function loginMtimeMs(c) {
  for (const rel of ['Default/Network/Cookies', 'Default/Cookies', '']) {
    try {
      return lstatSync(rel ? join(c.profilePath, ...rel.split('/')) : c.profilePath).mtimeMs;
    } catch {}
  }
  return c.statePath && existsSync(c.statePath) ? lstatSync(c.statePath).mtimeMs : 0;
}

function pickNewestSource(candidates) {
  return candidates
    .filter(sourceHasData)
    .map((c) => ({ ...c, loginMtimeMs: loginMtimeMs(c) }))
    .sort((a, b) => b.loginMtimeMs - a.loginMtimeMs)[0] ?? null;
}

/** cpSync の filter: プロファイルのキャッシュ（再生成可）は移さない。ログイン実体だけ運ぶ。 */
function profileCopyFilter(sourceRoot) {
  const skip = PROFILE_CACHE_SUBDIRS.map((p) => p.split('/').join(sep).toLowerCase());
  return (src) => {
    const rel = relative(sourceRoot, src).toLowerCase();
    if (!rel) return true;
    return !skip.some((s) => rel === s || rel.startsWith(s + sep));
  };
}

function inspectLock(service, options) {
  const lock = readAuthLock(service, { authOptions: options });
  if (!lock.exists) return { exists: false, state: 'none', metadata: null };
  if (!lock.metadata) return { exists: true, state: 'unreadable', metadata: null };
  let state = 'foreign-host';
  if (lock.metadata.hostname === hostname()) {
    try {
      process.kill(lock.metadata.pid, 0);
      state = 'active';
    } catch {
      state = 'stale-candidate';
    }
  }
  return { exists: true, state, metadata: lock.metadata };
}

export function inspectDoctor(context = {}, selected = null) {
  const options = authOptions(context);
  const paths = inspectPaths(context, selected);
  const registry = loadAuthRegistry({ cwd: context.repoRoot ?? REPO_ROOT });
  const ancestor = existingAncestor(paths.authRoot);
  let readable = false;
  let writable = false;
  try { accessSync(ancestor, constants.R_OK); readable = true; } catch {}
  try { accessSync(ancestor, constants.W_OK); writable = true; } catch {}
  let freeBytes = null;
  try { const stat = statfsSync(ancestor); freeBytes = stat.bavail * stat.bsize; } catch {}

  const services = paths.services.map((item) => {
    const entry = registry.services[item.service];
    const legacySources = legacyCandidates(context, entry).filter(sourceHasData);
    const legacyExists = legacySources.length > 0;
    const targetExists = existsSync(item.profilePath) || Boolean(item.statePath && existsSync(item.statePath));
    return {
      service: item.service,
      profileExists: existsSync(item.profilePath),
      stateExists: Boolean(item.statePath && existsSync(item.statePath)),
      legacyExists,
      legacySources: legacySources.map((c) => ({ label: c.label, profilePath: c.profilePath })),
      duplicateProfileLocations: legacyExists && targetExists,
      lock: inspectLock(item.service, options),
      note: 'profileExistsはauthenticatedを意味しない',
    };
  });
  const warnings = [];
  if ((context.env ?? process.env).DOBOKU_PROFILE_ROOT) {
    warnings.push('DOBOKU_PROFILE_ROOTはdeprecated。DOBOKU_AUTH_ROOTへ新しいOS外部auth rootを設定する');
  }
  if (!writable) warnings.push(`auth rootを作成できる権限がない: ${ancestor}`);
  for (const item of services) {
    for (const src of item.legacySources) {
      warnings.push(`${item.service}: ${src.label} に profile あり（${src.profilePath}）。auth:migrate を dry-run で確認する`);
    }
  }
  if (services.some((item) => item.lock.exists)) warnings.push('service lockあり。自動削除せずPID/hostnameを確認する');
  return {
    ok: paths.ok && readable && writable,
    command: 'doctor',
    authRoot: paths.authRoot,
    authRootExists: existsSync(paths.authRoot),
    checkedAncestor: ancestor,
    readable,
    writable,
    freeBytes,
    warnings,
    services,
  };
}

function migrationPlan(context, service) {
  const repoRoot = context.repoRoot ?? REPO_ROOT;
  const options = authOptions(context);
  const entry = loadAuthRegistry({ cwd: repoRoot }).services[service];
  if (!entry) throw new Error(`未知のservice: ${service}`);
  const candidates = legacyCandidates(context, entry);
  const source = pickNewestSource(candidates) ?? legacyPaths(repoRoot, entry);
  const skippedSources = candidates
    .filter((c) => sourceHasData(c) && c.profilePath !== source.profilePath)
    .map((c) => ({ label: c.label, profilePath: c.profilePath, loginMtimeMs: loginMtimeMs(c) }));
  const target = {
    profilePath: resolveProfileDir(service, options),
    statePath: resolveStatePath(service, options),
  };
  const lock = readAuthLock(service, { authOptions: options });
  const sourceExists = sourceHasData(source);
  const targetBlocked = isNonEmpty(target.profilePath) || Boolean(target.statePath && existsSync(target.statePath));
  const browserInUse = hasBrowserLock(source.profilePath) || hasBrowserLock(target.profilePath);
  return {
    service,
    source,
    skippedSources,
    target,
    sourceExists,
    targetBlocked,
    browserInUse,
    lockExists: lock.exists,
    estimatedBytes: pathSize(source.profilePath) + (source.statePath ? pathSize(source.statePath) : 0),
  };
}

export function migrateAuthProfile(context = {}, service, commit = false) {
  if (!service || service === 'all') throw new Error('migrateは単一の--serviceが必須');
  const plan = migrationPlan(context, service);
  if (!plan.sourceExists) return { ok: false, command: 'migrate', dryRun: !commit, status: 'source-missing', ...plan };
  if (plan.lockExists) return { ok: false, command: 'migrate', dryRun: !commit, status: 'locked', ...plan };
  if (plan.browserInUse) return { ok: false, command: 'migrate', dryRun: !commit, status: 'browser-in-use', ...plan };
  if (plan.targetBlocked) return { ok: false, command: 'migrate', dryRun: !commit, status: 'target-not-empty', ...plan };
  if (!commit) return { ok: true, command: 'migrate', dryRun: true, status: 'ready', sourceRetained: true, ...plan };

  const options = authOptions(context);
  const lock = acquireAuthLock(service, { command: 'migrate', authOptions: options });
  try {
    if (existsSync(plan.source.profilePath)) {
      mkdirSync(dirname(plan.target.profilePath), { recursive: true });
      // キャッシュ（Cache / Code Cache / Service Worker …）は運ばない。Windows 実測で 1.4GB のうち
      // ログインに要るのは 56MB だった。除外一覧は PROFILE_CACHE_SUBDIRS（disk-hygiene と共通）。
      cpSync(plan.source.profilePath, plan.target.profilePath, {
        recursive: true,
        errorOnExist: true,
        force: false,
        filter: profileCopyFilter(plan.source.profilePath),
      });
    }
    if (plan.source.statePath && existsSync(plan.source.statePath)) {
      mkdirSync(dirname(plan.target.statePath), { recursive: true });
      cpSync(plan.source.statePath, plan.target.statePath, { errorOnExist: true, force: false });
    }
    return {
      ok: true,
      command: 'migrate',
      dryRun: false,
      status: 'copied-needs-status',
      sourceRetained: true,
      cleanupAvailable: false,
      ...plan,
    };
  } finally {
    lock.release();
  }
}

async function openAuthContext(service, context, headed) {
  const options = authOptions(context);
  const profilePath = resolveProfileDir(service, options);
  const { chromium } = context.playwright ?? (await import('playwright'));
  const proxy = (context.env ?? process.env).HTTPS_PROXY || (context.env ?? process.env).HTTP_PROXY;
  // 認証 CLI は人が操作する短命プロセスで service lock も持つので起動ガードは掛けず、
  // 省キャッシュ設定（Service Worker 遮断・ディスクキャッシュ最小化）だけ重ねる。
  const browser = await chromium.launchPersistentContext(profilePath, mergeLeanOptions({
    channel: 'chrome',
    headless: !headed,
    proxy: proxy ? { server: proxy } : undefined,
    ignoreHTTPSErrors: true,
    viewport: { width: 1366, height: 1000 },
    args: ['--disable-blink-features=AutomationControlled'],
  }, { allowServiceWorkers: (context.env ?? process.env).DOBOKU_PW_ALLOW_SW === '1' }));
  const statePath = resolveStatePath(service, options);
  if (loadAuthRegistry({ cwd: context.repoRoot ?? REPO_ROOT }).services[service].sessionMode === 'profile-plus-state' && statePath && existsSync(statePath)) {
    try {
      const state = JSON.parse(readFileSync(statePath, 'utf8'));
      if (Array.isArray(state.cookies) && state.cookies.length > 0) await browser.addCookies(state.cookies);
    } catch {}
  }
  return { browser, page: browser.pages()[0] ?? (await browser.newPage()), statePath };
}

export async function statusAuthService(context = {}, service) {
  if (!service) throw new Error('statusは--serviceまたは--allが必須');
  const repoRoot = context.repoRoot ?? REPO_ROOT;
  const adapter = loadAuthAdapter(service, { repoRoot });
  if (!adapter.supported) return { ok: false, service, ...classifyAuthSnapshot(adapter, {}) };
  const options = authOptions(context);
  const record = (result) => recordAuthStatus(service, result, options);

  return withAuthLock(service, { command: 'status', authOptions: authOptions(context) }, async () => {
    let opened;
    try {
      if (!context.skipSharedImport) importSharedState(service, options);
      if (!existsSync(resolveProfileDir(service, options))) return record({ status: 'expired', reason: 'profile未作成' });
      opened = await openAuthContext(service, context, loadAuthRegistry({ cwd: repoRoot }).services[service].statusHeaded === true);
      await opened.page.goto(adapter.checkUrl, { waitUntil: 'domcontentloaded', timeout: context.timeoutMs ?? 60000 });
      const result = await pollAuthStatus(
        async () => classifyAuthSnapshot(adapter, await captureAuthSnapshot(service, opened.page)),
        { attempts: context.statusAttempts ?? 6, sleep: (ms) => opened.page.waitForTimeout(ms) },
      );
      return record(result);
    } catch (error) {
      return record({ status: 'blocked', reason: String(error.message).slice(0, 200) });
    } finally {
      if (opened) await opened.browser.close().catch(() => {});
    }
  });
}

export async function loginAuthService(context = {}, service) {
  if (!service || service === 'all') throw new Error('loginは単一の--serviceが必須（all不可）');
  const repoRoot = context.repoRoot ?? REPO_ROOT;
  const adapter = loadAuthAdapter(service, { repoRoot });
  if (!adapter.supported) return { ok: false, service, status: 'unsupported', reason: adapter.unsupportedReason };
  const options = authOptions(context);

  const record = (result) => recordAuthStatus(service, result, options);
  if (service === 'kdp') {
    console.error('KDP: 画面の「ログインしたままにする」に印を付けてください。');
    console.error('本人確認時は「このブラウザではコードを要求しない」に印を付けてください。');
  }

  return withAuthLock(service, { command: 'login', authOptions: options }, async () => {
    let opened;
    try {
      ensureAuthDirectories(service, options);
      opened = await openAuthContext(service, context, true);
      await opened.page.goto(adapter.loginUrl, { waitUntil: 'domcontentloaded', timeout: context.timeoutMs ?? 60000 });
      const deadline = Date.now() + (context.timeoutMs ?? 600000);
      let result = { status: 'unknown', reason: 'account assert未確認' };
      let previousUrl = null;
      const settledHosts = [...adapter.settledHosts, ...hostsOf(adapter.checkUrl)];
      while (Date.now() < deadline) {
        const current = await captureAuthSnapshot(service, opened.page).catch(() => ({ url: opened.page.url() }));
        result = classifyAuthSnapshot(adapter, current);
        // 対話ログインでは本人確認を人間が完了できるよう、その画面を保持する。
        // 自動操作・再遷移はせず待つ。status の blocked 判定や成功条件は変えない。
        if (result.status === 'blocked') {
          await opened.page.waitForTimeout(2500);
          continue;
        }
        // ログインを終えて落ち着いたときだけ確認ページへ移す（入力中の画面を奪わない）
        if (canLeaveLoginPage({ ...current, previousUrl, settledHosts, loginPattern: adapter.expiredPattern })) {
          await opened.page.goto(adapter.checkUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
          // 口座の表示はあとから描画される。描画を待たずに開き直すと、いつまでも読めない
          result = await pollAuthStatus(
            async () => classifyAuthSnapshot(adapter, await captureAuthSnapshot(service, opened.page).catch(() => ({ url: opened.page.url() }))),
            { sleep: (ms) => opened.page.waitForTimeout(ms) },
          );
          if (result.status === 'authenticated') break;
        }
        previousUrl = current.url;
        await opened.page.waitForTimeout(2500);
      }
      if (result.status === 'authenticated' && opened.statePath) {
        await opened.browser.storageState({ path: opened.statePath });
      }
      return record(result);
    } catch (error) {
      return record({ status: 'blocked', reason: String(error.message).slice(0, 200) });
    } finally {
      if (opened) await opened.browser.close().catch(() => {});
    }
  });
}

export async function executeAuthCommand(argv, context = {}) {
  const args = parseAuthArgs(argv);
  if (args.help) return { ok: true, command: 'help', help: HELP };
  if (args.command === 'paths') return inspectPaths(context, args.service);
  if (args.command === 'doctor') return inspectDoctor(context, args.service);
  if (args.command === 'migrate') return migrateAuthProfile(context, args.service, args.commit);
  if (args.command === 'login') {
    if (managedByStats(args.service)) {
      const options = authOptions(context);
      resolveProfileDir(args.service, options); // CI・利用制限の検査を先に通す
      const status = refreshShared(args.service, options, { human: true });
      if (status !== 'ok') return { ok: false, service: args.service, status };
      return statusAuthService(context, args.service);
    }
    return loginAuthService({ ...context, timeoutMs: args.timeoutMs }, args.service);
  }
  if (args.command === 'status') {
    const ids = args.all ? serviceIds(context) : serviceIds(context, args.service);
    const results = [];
    const services = loadAuthRegistry({ cwd: context.repoRoot ?? REPO_ROOT }).services;
    for (const service of ids) {
      const result = await statusAuthService(context, service);
      // 既存の欄はそのまま。資格情報・自動の入り直し・最後の結果・失敗印を足す（資格情報は有無だけ・値は読まない）
      results.push({ ...result, ...authStatusExtras(service, services[service], authOptions(context), { env: context.env, platform: context.platform, exec: context.exec }) });
    }
    return { ok: results.every((item) => item.ok), command: 'status', results };
  }
  throw new Error(`未知のcommand: ${args.command}`);
}

function printHuman(result) {
  if (result.command === 'help') return result.help;
  if (result.command === 'paths') {
    return [`auth root: ${result.authRoot}`, ...result.services.map((item) => `${item.service}: profile=${item.profilePath} state=${item.statePath ?? '-'} lock=${item.lockPath}`)].join('\n');
  }
  if (result.command === 'doctor') {
    return [`doctor: ${result.ok ? 'OK' : 'FAIL'}`, `auth root: ${result.authRoot}`, ...result.warnings.map((item) => `WARN: ${item}`), ...result.services.map((item) => `${item.service}: profile=${item.profileExists ? 'exists' : 'missing'} state=${item.stateExists ? 'exists' : 'n/a'} lock=${item.lock.state}`)].join('\n');
  }
  return JSON.stringify(result, null, 2);
}

async function main() {
  const parsed = parseAuthArgs(process.argv.slice(2));
  try {
    const result = redactAuthDiagnostic(await executeAuthCommand(process.argv.slice(2)));
    if (parsed.command === 'login' && result.ok && !resumeAfterLogin([parsed.service])) result.ok = false;
    console.log(parsed.json ? JSON.stringify(result, null, 2) : printHuman(result));
    process.exitCode = typeof result.exitCode === 'number' ? result.exitCode : (result.ok ? 0 : 2);
  } catch (error) {
    const result = redactAuthDiagnostic({ ok: false, error: error.code ?? 'AUTH_CLI_ERROR', message: error.message });
    console.error(parsed.json ? JSON.stringify(result, null, 2) : `ERROR: ${result.message}`);
    process.exitCode = 1;
  }
}

if (isCliEntry(import.meta.url)) await main();
