#!/usr/bin/env node
/**
 * session-preflight.mjs — ログインの保存済みセッションを、切れる前に確かめる（ブラウザを開かない）。毎朝の入口も兼ねる。
 *
 * なぜ要るか: 2026-12-02 の Mac 入れ替え後に 9 サービスすべてが切れていたのに、気づくのは土曜の収集が落ちてからだった。
 * stats47 と同じく、cookie の期限を毎朝読み、切れたものだけ自動で入り直し、残りを通知する（stats47 の session-preflight /
 * relogin-expired の移植）。判定の部品は scripts/lib/session-preflight.mjs、認証 cookie の名前は
 * .claude/config/playwright-auth-profiles.json の services.<id>.session。
 *
 * Usage:
 *   npm run auth:preflight                 # 一覧（読むだけ）
 *   npm run auth:preflight -- --json
 *   npm run auth:daily                     # = --relogin --write --notify（毎朝。予定タスク doboku-daily と login-check.sh が呼ぶ）
 *     --relogin  切れた・切れそうで自動ログインできるサービス（失敗印なし）だけ auth:refresh を 1 回起動し、もう一度確かめる
 *     --write    結果を auth root の metadata/session-preflight.json に置く
 *     --notify   要対応があれば macOS に通知する（復旧コマンド入り）
 *   --warn-days N（既定 3）
 * 罠: valid は「保存済み cookie が期限内」で、ログインの証明ではない（提供元が先に切ることがある）。確かめるのは auth:status。
 *   ココナラは cookie で判定できず「確認できない」になる（ココナラは実機で認証 cookie の名前を確かめたら台帳に書く）。
 * exit: 0 要対応なし / 1 要対応あり（切れている・期限が近い・失敗印） / 2 検査不成立（対象 0 件・全件読めない）
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { resumeAfterLogin } from '../lib/auth-resume.mjs';
import { resolveMetadataPath } from '../lib/playwright-auth-profile.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { DEFAULT_WARN_DAYS, formatPreflight, notificationText, preflightAlerts, reloginTargets, runPreflight } from '../lib/session-preflight.mjs';

const TAG = '[session-preflight]';
const args = parseCliArgs({
  json: { type: 'boolean' },
  write: { type: 'boolean' },
  notify: { type: 'boolean' },
  relogin: { type: 'boolean' },
  'warn-days': { type: 'string' },
});
const options = { cwd: REPO_ROOT, repoRoot: REPO_ROOT, env: process.env };
const warnDays = args.warnDays ? Number(args.warnDays) : DEFAULT_WARN_DAYS;

function notify(message) {
  if (process.platform !== 'darwin') return;
  try { execFileSync('osascript', ['-e', `display notification ${JSON.stringify(message.slice(0, 220))} with title "doboku-note ログイン点検"`]); } catch { /* 通知できなくても結果は出す */ }
}

let result = runPreflight({ options, warnDays });
const reloginRuns = [];
let resumed = true;
if (args.relogin) {
  const targets = reloginTargets(result).map((s) => s.service);
  if (targets.length) {
    console.error(`${TAG} 自動で入り直す: ${targets.join(', ')}`);
    const r = spawnSync(process.execPath, [join(REPO_ROOT, 'scripts/ops/auth-session-refresh.mjs'), '--service', targets.join(','), '--json', '--quiet', '--no-resume'], { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
    let rows = [];
    try {
      const data = JSON.parse(r.stdout);
      if (!Array.isArray(data.results) || !data.checked) throw new Error('対象なし');
      rows = data.results;
    } catch { resumed = false; }
    const recovered = rows.filter(row => row.status === 'ok' && targets.includes(row.service)).map(row => row.service);
    resumed = resumed && resumeAfterLogin(recovered);
    if (args.notify) {
      const human = rows.filter(row => ['blocked', 'human_required', 'login_failed', 'no_credential'].includes(row.status));
      if (human.length) notify('本人の確認が必要です ' + human.map(row => row.service).join('・'));
    }
    reloginRuns.push({ services: targets, exit: r.status });
    result = runPreflight({ options, warnDays });
  } else {
    console.error(`${TAG} 自動で入り直す対象 0 件（切れた・切れそうで自動ログインできるものが無い）`);
  }
}
result = { ...result, relogin: reloginRuns };

const known = result.services.filter((s) => s.state !== 'unknown').length;
if (args.write) {
  const path = join(dirname(resolveMetadataPath('note', options)), 'session-preflight.json');
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`, { mode: 0o600 });
}
console.log(args.json ? JSON.stringify(result, null, 2) : formatPreflight(result));
const alerts = preflightAlerts(result);
console.error(`${TAG} サービス ${result.services.length} 件を確認・判定できた ${known} 件・要対応 ${alerts.length} 件`);
const text = notificationText(alerts.filter(a => !reloginRuns.some(r => r.services.includes(a.service)) &&
  (a.state === 'autologin_failed' || (!a.autoLogin && a.state === 'expired'))));
if (args.notify && text) notify(text);
process.exitCode = known === 0 ? 2 : !resumed || alerts.length || reloginRuns.some(r => r.exit !== 0) ? 1 : 0;
