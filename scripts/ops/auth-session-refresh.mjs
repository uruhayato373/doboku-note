#!/usr/bin/env node
/**
 * auth-session-refresh.mjs — A8 / もしも / KDP / note / ココナラのログインを手元の Mac で保つ。
 *   土曜の Mac 収集（scripts/ops/weekly-collect.mjs）の auth 段が呼ぶ。毎日の launchd・Windows タスクは無い（DN-0817）。
 *   CI（GitHub Actions）はログインしないので、ここは CI へ state を渡さない。
 * ---------------------------------------------------------------------------
 * なぜ要るか:
 *   A8 などは揮発性 Cookie で、放っておくと次の取得時に切れている。人が気づいて再ログインするまで収集が止まる。
 *   stats47 は同じ問題を `refresh-session.mjs` で解いているので、同じ仕組みを移した。
 *   土曜の収集の最初にこれを回し、切れていれば資格情報ストアの ID/PW で 1 回だけ入り直してから各取得へ進む。
 *
 * 流れ（サービスごと）:
 *   1. 共用 state の取り込み: A8・もしもは stats47 と同じ口座。stats47 が復旧時に
 *      `~/.local/share/asp-sessions/<service>-state.json` へ保存する state の方が新しければ auth root へ写す。
 *      同じ口座へ両プロジェクトから毎日ログインしないため、ここで通れば 2 には進まない
 *   2. 確認: `auth:status` と同じ判定（口座 assert 付き）
 *   3. 切れていれば OS の資格情報ストア（Mac キーチェーン / Windows 資格情報マネージャー）の ID/PW で
 *      1 回だけログインし、もう一度 2 で確かめる
 *
 * 守ること（stats47 と同じ）:
 *   - ID/PW は scripts/lib/credential-store.mjs からだけ読む。ログ・引数・ファイルへ出さない
 *   - 2FA / CAPTCHA / 追加確認は突破しない。human_required で止めて通知する
 *   - 2FA・CAPTCHA・ID/PW 不通は 1 回で止め、失敗印（auth root の metadata/<service>.autologin-failed）を残す。
 *     判定できない失敗（error など）は metadata/<service>.undetermined-count で数え、2 回続いたら印を書く（stats47 と同じ・2026-12-02）。
 *     人のログイン成功まで停止する。画面側の error だけ 7 日後に再試行する
 *   - 共用口座以外（KDP・note・ココナラ）は doboku-note 専用の項目だけを使う
 *
 * 資格情報の登録（オーナーが各 PC で 1 回だけ。値を省くとパスワードを対話入力できる）:
 *   Mac:     security add-generic-password -s doboku-note-auth-<service> -a <ログインID> -w
 *   Windows: cmdkey /generic:doboku-note-auth-<service> /user:<ログインID> /pass
 *   A8・もしもは stats47 の項目（stats47-measurement-a8 / -moshimo）があればそれを使う。
 *   doboku-note だけ別にするなら doboku-note-auth-a8 / -moshimo を登録する（こちらが優先）
 *
 * 使い方:
 *   node scripts/ops/auth-session-refresh.mjs [--service a8,moshimo,kdp] [--dry-run|--no-login] [--json]
 *   --service を省くと、資格情報の出どころ（共用 state か資格情報ストア）がある service だけを回す
 *   --dry-run: 取り込み判定と status だけ（取り込みの書き込み・ログインはしない）
 *   --no-login: 共用 state の取り込みと status まで（資格情報ストアでのログインはしない）
 * 実行: 土曜の Mac 収集（node scripts/ops/weekly-collect.mjs の auth 段）。単独でも手で実行できる
 *
 * exit: 0 全件 ok（または対象外）/ 1 いずれかが要対応（通知済み）/ 2 検査不成立（Mac・Windows 以外・対象 0 件）
 * ---------------------------------------------------------------------------
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  AUTO_LOGIN,
  classifyLoginOutcome,
  clearAuthFailure,
  failMarkDecision,
  failMarkPath,
  decideFailureMark,
  undeterminedCountPath,
  UNDETERMINED_LIMIT,
  importSharedState,
  needsHuman,
  rejectedUserReason,
  keychainServiceNames,
  maskLoginText,
  sharedStatePath,
  submitLoginForm,
} from '../lib/auth-session-refresh.mjs';
import { credentialsBlocked, credentialStoreSupported, hasSecret, readFirstCredential } from '../lib/credential-store.mjs';
import { resumeAfterLogin } from '../lib/auth-resume.mjs';
import { managedByStats, refreshShared } from '../lib/shared-asp-login.mjs';
import { withAuthLock } from '../lib/playwright-auth-lock.mjs';
import {
  ensureAuthDirectories,
  loadAuthRegistry,
  resolveProfileDir,
  resolveStatePath,
} from '../lib/playwright-auth-profile.mjs';
import { mergeLeanOptions } from '../lib/playwright-launch.mjs';
import { REPO_ROOT, statusAuthService } from './playwright-auth.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';

const TAG = '[auth-session-refresh]';
const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const DRY_RUN = argv.includes('--dry-run');
const NO_LOGIN = DRY_RUN || argv.includes('--no-login');
const IS_MAC = process.platform === 'darwin';
const AS_JSON = argv.includes('--json');
const authOptions = { cwd: REPO_ROOT, repoRoot: REPO_ROOT, env: process.env };

function storedCredential(service) {
  // 読み口は credential-store だけ（手元の PC の資格情報ストア）
  return readFirstCredential(keychainServiceNames(service));
}

function hasStoredCredential(service) {
  return keychainServiceNames(service).some((name) => hasSecret(name));
}

// Windows の通知: 文言は環境変数で渡す（コマンド文字列へ埋め込まない）
const WINDOWS_NOTIFY_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms
$n = New-Object System.Windows.Forms.NotifyIcon
$n.Icon = [System.Drawing.SystemIcons]::Warning
$n.Visible = $true
$n.ShowBalloonTip(10000, 'doboku-note ログイン維持', $env:DOBOKU_NOTIFY_TEXT, 'Warning')
Start-Sleep -Seconds 10
$n.Dispose()
`;

function notify(message) {
  try {
    if (IS_MAC) {
      execFileSync('osascript', ['-e', `display notification ${JSON.stringify(message)} with title "doboku-note ログイン維持"`]);
    } else if (process.platform === 'win32') {
      execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_NOTIFY_SCRIPT], {
        env: { ...process.env, DOBOKU_NOTIFY_TEXT: message.slice(0, 250) },
        stdio: 'ignore',
        windowsHide: true,
      });
    }
  } catch { /* 通知は補助 */ }
}

async function pageSignals(page, service) {
  const raw = await page.evaluate(() => {
    const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const hasPassword = [...document.querySelectorAll('input[type=password]')].some(visible);
    const text = document.body?.innerText ?? '';
    const frames = [...document.querySelectorAll('iframe')].map((f) => ({ src: f.getAttribute('src') || '', visible: visible(f) }));
    // 拒否の理由（「メールアドレスまたはパスワードが違います」等）を残すため、エラー表示らしい要素の文言だけを拾う
    const errorText = [...document.querySelectorAll('[role=alert], [class*=error], [class*=Error], [class*=alert], [class*=flash], [class*=warning]')]
      .filter(visible).map((el) => el.innerText.trim()).filter(Boolean).join(' / ');
    return { hasPassword, text, frames, errorText };
  }).catch(() => null);
  if (!raw) return { hasPassword: true, hasChallenge: true, errorText: '' };
  const codeField = AUTO_LOGIN[service].challengeSelector;
  const hasCodeField = codeField ? await page.locator(codeField).first().isVisible().catch(() => false) : false;
  return { hasPassword: raw.hasPassword, hasChallenge: needsHuman(service, { ...raw, hasCodeField }), errorText: maskLoginText(raw.errorText) };
}

/**
 * エージェント（Claude Code が実行するコマンドは CLAUDECODE=1）からは資格情報でログインしない。
 * 実行はオーナーと土曜の Mac 収集（2026-10-01: エージェントが自動ログインを走らせて失敗印を付けた）。
 * credential-store も同じ条件で読まないが、ここで先に止めて「資格情報が無い」と誤って言わない。
 */
const CREDENTIALS_BLOCKED = credentialsBlocked();

const submitCredential = submitLoginForm;

/** 3. 資格情報ストアの ID/PW で 1 回だけログインし、state を保存する。 */
async function autoLogin(service, cred, checkUrl) {
  const spec = AUTO_LOGIN[service];
  return withAuthLock(service, { command: 'auto-login', authOptions }, async () => {
    ensureAuthDirectories(service, authOptions);
    const { chromium } = await import('playwright');
    const context = await chromium.launchPersistentContext(resolveProfileDir(service, authOptions), mergeLeanOptions({
      channel: 'chrome',
      headless: !spec.headed,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      viewport: { width: 1366, height: 1000 },
      args: ['--disable-blink-features=AutomationControlled'],
    }));
    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto(spec.loginUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if ((await pageSignals(page, service)).hasChallenge || spec.challengeUrl?.test(page.url())) {
        return { status: 'human_required', reason: '本人確認画面では入力しない' };
      }
      await submitCredential(page, spec, cred);
      let signals = await pageSignals(page, service);
      let status = classifyLoginOutcome(service, { url: page.url(), ...signals });
      if (status === 'ok' && checkUrl) {
        // 確認先（KDP は Reports）で別途パスワードを求められたら、同じ資格情報で 1 回だけ送る
        await page.goto(checkUrl, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
        await page.waitForTimeout(3000);
        const next = await pageSignals(page, service);
        if (next.hasChallenge || spec.challengeUrl?.test(page.url())) return { status: 'human_required', reason: '本人確認が必要' };
        if (next.hasPassword) {
          await submitCredential(page, spec, cred);
          signals = await pageSignals(page, service);
          status = classifyLoginOutcome(service, { url: page.url(), ...signals });
        }
      }
      if (status !== 'ok') {
        // 次に人が見るときに理由が分かるよう、送信後の場所・表示の文言・画面の写しを残す（ID/PW は書かない）
        const shot = `${failMarkPath(service, authOptions)}.png`;
        await page.screenshot({ path: shot }).catch(() => {});
        const where = page.url().split('?')[0];
        return { status, reason: `送信後 ${where}・表示「${signals.errorText || '文言なし'}」・画面 ${shot}` };
      }
      const statePath = resolveStatePath(service, authOptions);
      if (statePath) {
        await context.storageState({ path: statePath });
        try { chmodSync(statePath, 0o600); } catch { /* best-effort */ }
      }
      return { status: 'ok' };
    } finally {
      await context.close().catch(() => {});
    }
  });
}

async function refresh(service) {
  const result = { service };
  if (AUTO_LOGIN[service].inProcessOnly) {
    return { ...result, status: 'skipped', reason: 'ログイン状態を別プロセスへ持ち出せないため、取得スクリプトの中でログインする（asp-browser の openAsp）' };
  }
  const failMark = failMarkPath(service, authOptions);
  result.sharedImport = importSharedState(service, authOptions, { dryRun: DRY_RUN });

  let status = await statusAuthService({ repoRoot: REPO_ROOT, skipSharedImport: true }, service);
  result.statusBefore = status.status;

  if (status.status !== 'authenticated') {
    if (NO_LOGIN) return { ...result, status: 'needs-login', reason: status.reason };
    if (existsSync(failMark) && !failMarkDecision({ markText: readFileSync(failMark, 'utf8'), markMtimeMs: statSync(failMark).mtimeMs }).retry) {
      return { ...result, status: 'blocked', reason: `前回の自動ログインが失敗したため停止中。npm run auth:login -- --service ${service} で入り直す` };
    }
    if (CREDENTIALS_BLOCKED) {
      return { ...result, status: 'agent_skipped', reason: 'DOBOKU_BLOCK_CREDENTIALS=1 のため資格情報でログインしない' };
    }
    // 画面不明・利用制限・口座不一致を期限切れとみなして再送しない。
    if (status.status !== 'expired') return { ...result, status: status.status, reason: status.reason };
    if (managedByStats(service)) {
      const shared = refreshShared(service, authOptions);
      if (shared !== 'ok') return { ...result, status: shared, reason: '共用口座の復旧はStats47で停止。重複送信しない' };
      const verified = await statusAuthService({ repoRoot: REPO_ROOT, skipSharedImport: true }, service);
      return { ...result, status: verified.ok ? 'ok' : verified.status, reason: verified.reason };
    }
    const cred = storedCredential(service);
    if (!cred) {
      return { ...result, status: 'no_credential', reason: `資格情報ストアに ${keychainServiceNames(service).join(' / ')} が無い` };
    }
    const rejected = rejectedUserReason(service, cred.user);
    if (rejected) return { ...result, status: 'no_credential', reason: `${cred.source}: ${rejected}` };
    const checkUrl = service === 'kdp' ? loadAuthRegistry({ cwd: REPO_ROOT }).services.kdp.checkUrl : null;
    const login = await autoLogin(service, cred, checkUrl).catch((e) => ({ status: 'error', reason: String(e.message).slice(0, 160) }));
    result.loggedInWith = cred.source;
    status = login.status === 'ok' ? await statusAuthService({ repoRoot: REPO_ROOT, skipSharedImport: true }, service) : { status: login.status, reason: login.reason };
    if (status.status !== 'authenticated') {
      // 口座不一致・2FA・ID/PW 不通は自動で繰り返さない（アカウントロックと別口座の混入を避ける）
      const reason = status.status === 'human_required'
        ? `2FA/CAPTCHA 等の人の確認が必要（npm run auth:login -- --service ${service}）${status.reason ? `・${status.reason}` : ''}`
        : `自動ログイン後も authenticated にならない（${status.reason ?? status.status}）`;
      mkdirSync(dirname(failMark), { recursive: true });
      const countPath = undeterminedCountPath(service, authOptions);
      const previous = existsSync(countPath) ? Number(readFileSync(countPath, 'utf8').trim()) || 0 : 0;
      const decision = decideFailureMark(status.status, previous);
      if (!decision.mark) {
        writeFileSync(countPath, `${decision.count}\n`, { mode: 0o600 });
        return { ...result, status: status.status, reason: `${reason}（判定できない失敗 ${decision.count} 回目・${UNDETERMINED_LIMIT} 回続いたら失敗印）` };
      }
      rmSync(countPath, { force: true });
      writeFileSync(failMark, `${new Date().toISOString()} ${status.status} ${reason}\n`, { mode: 0o600 });
      return { ...result, status: status.status === 'authenticated' ? 'ok' : status.status, reason };
    }
  }
  clearAuthFailure(service, authOptions);
  result.status = 'ok';

  return result;
}

async function main() {
  if (!credentialStoreSupported()) {
    console.error(`${TAG} Mac・Windows 専用（OS の資格情報ストアを使う）。検査不成立。`);
    return 2;
  }
  const registry = loadAuthRegistry({ cwd: REPO_ROOT });
  const requested = opt('--service')?.split(',').map((s) => s.trim()).filter(Boolean);
  const candidates = new Set(requested ?? Object.keys(AUTO_LOGIN));
  const targets = [];
  const skipped = [];
  for (const service of candidates) {
    if (!Object.hasOwn(AUTO_LOGIN, service) || !registry.services[service]?.credential?.autoLogin) throw new Error(`自動ログイン非対応の service: ${service}`);
    const shared = sharedStatePath(service);
    if (!requested && !(shared && existsSync(shared)) && !hasStoredCredential(service)) {
      skipped.push({ service, status: 'skipped', reason: `共用 state も資格情報（${keychainServiceNames(service).join(' / ')}）も無い` });
      continue;
    }
    targets.push(service);
  }
  if (targets.length === 0) {
    console.error(`${TAG} 対象 0 件（検査不成立）: ${skipped.map((s) => `${s.service}=${s.reason}`).join(' / ')}`);
    return 2;
  }

  const results = [];
  for (const service of targets) {
    const r = await refresh(service)
      .catch((e) => ({ service, status: 'error', reason: String(e.message).slice(0, 160) }));
    results.push(r);
    if (!NO_LOGIN && !argv.includes('--quiet') && ['human_required', 'login_failed', 'no_credential', 'blocked'].includes(r.status)) {
      notify(service + ' のログインに本人の確認が必要です（' + r.status + '）');
    }
  }
  const recovered = results.filter(r => r.status === 'ok' && r.statusBefore === 'expired').map(r => r.service);
  const resumed = NO_LOGIN || argv.includes('--no-resume') || resumeAfterLogin(recovered);
  const all = [...results, ...skipped];
  if (AS_JSON) console.log(JSON.stringify({ dryRun: DRY_RUN, checked: results.length, results: all }, null, 2));
  else for (const r of all) console.log(`${TAG} ${JSON.stringify(r)}`);
  console.error(`${TAG} 対象 ${targets.length} 件を実検査 / ok ${results.filter((r) => r.status === 'ok').length} / 対象外 ${skipped.length}`);
  return resumed && results.every((r) => r.status === 'ok') ? 0 : 1;
}

if (isCliEntry(import.meta.url)) {
  process.exitCode = await main().catch((e) => {
    console.error(`${TAG} ERROR: ${e.message}`);
    return 1;
  });
}
