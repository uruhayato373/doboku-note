/**
 * session-preflight.mjs — 保存済みのログインセッションを、ブラウザを開かずに確かめる（読み取り専用・ネットワークに出ない）。
 *
 * 各サービスの専用プロファイルの Cookies（SQLite）か storageState の JSON から「認証 cookie の名前と期限」だけを読み、
 * 失敗印（metadata/<service>.autologin-failed）と合わせて 5 つの状態に分ける:
 *   valid（期限内）/ expiring（既定 3 日以内に切れる）/ expired（切れた・無い）/ autologin_failed（失敗印あり）/ unknown（確かめられない）
 * cookie の値は読まない（SQLite は名前と期限の列だけを SELECT し、state は読んだ直後に名前と期限だけへ写す）。
 * cookie の期限は上限で、提供元が先に切ることがある。valid はログインの証明ではない（確かめるのは auth:status）。
 *
 * stats47 の packages/ops/src/measurement/session-preflight.mjs の移植（2026-12-02）。認証 cookie の名前と domain の正本は
 * .claude/config/playwright-auth-profiles.json の services.<id>.session。CLI は scripts/ops/session-preflight.mjs。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loadAuthRegistry, resolveProfileDir, resolveStatePath } from './playwright-auth-profile.mjs';
import { describeLastStatus } from './auth-status-view.mjs';
import { failMarkPath } from './auth-session-refresh.mjs';
import { jstLabel } from './jst-date.mjs';

export const DEFAULT_WARN_DAYS = 3;
const DAY_MS = 86400000;
/** Chromium の expires_utc は 1601-01-01 からのマイクロ秒。Unix 起点との差（ミリ秒） */
const CHROME_EPOCH_OFFSET_MS = 11644473600000;

export const STATE_LABELS = { valid: '有効', expiring: '期限が近い', expired: '切れている', autologin_failed: '自動ログイン失敗', unknown: '確認できない' };
export const ALERT_STATES = new Set(['expiring', 'expired', 'autologin_failed']);

export function chromeTimeToMs(expiresUtc) {
  const value = Number(expiresUtc);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value / 1000 - CHROME_EPOCH_OFFSET_MS);
}

const inDomains = (domain, domains) => {
  const host = String(domain ?? '').replace(/^\./, '');
  return domains.some((root) => host === root || host.endsWith(`.${root}`));
};

/** storageState の cookies から、対象 domain の名前と期限だけを写す（値は持ち出さない） */
export function cookiesFromState(state, domains) {
  if (!Array.isArray(state?.cookies)) return null;
  return state.cookies.filter((c) => inDomains(c?.domain, domains)).map((c) => ({
    name: String(c.name),
    domain: String(c.domain),
    expiresAt: typeof c.expires === 'number' && c.expires > 0 ? Math.round(c.expires * 1000) : null,
  }));
}

/** sqlite3 -json の行（host_key・name・expires_utc・has_expires）を名前と期限にする */
export function cookiesFromChromeRows(rows, domains) {
  return rows.filter((r) => inDomains(r.host_key, domains)).map((r) => ({
    name: String(r.name),
    domain: String(r.host_key),
    expiresAt: Number(r.has_expires) === 0 ? null : chromeTimeToMs(r.expires_utc),
  }));
}

/**
 * 1 サービスの状態を決める純粋関数。cookies が null = プロファイルも state も無い。
 * @param {{ session?: { loginMarkers?: string[], unreadable?: string }, cookies: {name:string,expiresAt:number|null}[]|null, failMark?: {at:string}|null, now?: number, warnDays?: number }} input
 */
export function classifySession({ session = {}, cookies, failMark = null, now = Date.now(), warnDays = DEFAULT_WARN_DAYS }) {
  const base = { expiresAt: null, failedAt: failMark?.at ?? null };
  // 失敗印は cookie より先に見る。印がある間は auth:refresh が自動で入り直さない（アカウントロック回避）ので人が要る
  if (failMark) return { ...base, state: 'autologin_failed', reason: '前回の自動ログインが失敗し、人が確かめるまで自動で入り直さない' };
  if (session.unreadable) return { ...base, state: 'unknown', reason: session.unreadable };
  if (!session.loginMarkers?.length) return { ...base, state: 'unknown', reason: '認証 cookie の名前を実機で確かめていない' };
  if (cookies === null) return { ...base, state: 'expired', reason: 'この端末に専用プロファイルも state も無い（未ログイン）' };
  const auth = cookies.filter((c) => session.loginMarkers.includes(c.name));
  if (!auth.length) return { ...base, state: 'expired', reason: '認証 cookie が無い（ログアウト済みか期限切れで消えた）' };
  const persistent = auth.filter((c) => c.expiresAt !== null);
  if (!persistent.length) return { ...base, state: 'unknown', reason: '認証 cookie がセッション cookie だけで期限を持たない' };
  // 複数ある場合は最も早い期限で判定する（早めに知らせる側へ倒す）
  const expiresAt = Math.min(...persistent.map((c) => c.expiresAt));
  const withExpiry = { ...base, expiresAt: new Date(expiresAt).toISOString() };
  if (expiresAt <= now) return { ...withExpiry, state: 'expired', reason: '認証 cookie の期限が過ぎた' };
  if (expiresAt - now <= warnDays * DAY_MS) return { ...withExpiry, state: 'expiring', reason: `認証 cookie の期限まで ${warnDays} 日以内` };
  return { ...withExpiry, state: 'valid', reason: '認証 cookie が期限内（提供元が先に切ることはある）' };
}

/** 復旧コマンド。自動ログインできるサービスは auth:refresh、それ以外と失敗印ありは人の auth:login */
export function recoveryFor(service, { autoLogin, state }) {
  return autoLogin && state !== 'autologin_failed'
    ? `npm run auth:refresh -- --service ${service}`
    : `npm run auth:login -- --service ${service}`;
}

function chromeCookieFile(profileDir) {
  return ['Default/Network/Cookies', 'Default/Cookies'].map((p) => join(profileDir, p)).find((p) => existsSync(p)) ?? null;
}

/** プロファイルの Cookies を名前・期限の列だけ読む。immutable=1 で開くのでブラウザが開いていてもロックを取らない */
export function readProfileCookies(profileDir, domains, { exec = execFileSync } = {}) {
  const file = chromeCookieFile(profileDir);
  if (!file) return null;
  const out = exec('sqlite3', ['-readonly', '-json', `file:${encodeURI(file)}?immutable=1`,
    'SELECT host_key, name, expires_utc, has_expires FROM cookies'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return cookiesFromChromeRows(String(out).trim() ? JSON.parse(String(out)) : [], domains);
}

/** state とプロファイルの両方を読み、合わせた cookie を返す（どちらも無ければ null） */
function readServiceCookies(service, session, options, exec) {
  const domains = session.domains ?? [];
  let found = null;
  const statePath = resolveStatePath(service, options);
  if (statePath && existsSync(statePath)) found = cookiesFromState(JSON.parse(readFileSync(statePath, 'utf8')), domains) ?? [];
  const profileDir = resolveProfileDir(service, options);
  if (existsSync(profileDir)) {
    const fromProfile = readProfileCookies(profileDir, domains, { exec });
    if (fromProfile) found = [...(found ?? []), ...fromProfile];
  }
  return found;
}

function readFailMark(service, options) {
  const path = failMarkPath(service, options);
  if (!existsSync(path)) return null;
  const first = readFileSync(path, 'utf8').trim().split(/\s+/)[0];
  return { at: Number.isFinite(Date.parse(first)) ? new Date(first).toISOString() : statSync(path).mtime.toISOString() };
}

/**
 * 全サービスの事前確認。ファイルを読むだけ。
 * @param {{ options?: object, now?: number, warnDays?: number, exec?: Function }} [input] options は playwright-auth-profile の解決オプション
 */
export function runPreflight({ options = {}, now = Date.now(), warnDays = DEFAULT_WARN_DAYS, exec = execFileSync } = {}) {
  const registry = loadAuthRegistry(options);
  const services = Object.entries(registry.services).map(([service, entry]) => {
    const session = entry.session ?? {};
    const autoLogin = entry.credential?.autoLogin === true;
    let cookies = null;
    let readError = null;
    try { cookies = session.unreadable || !session.loginMarkers?.length ? null : readServiceCookies(service, session, options, exec); }
    catch (error) { readError = String(error?.message ?? error).split('\n')[0].slice(0, 120); }
    const failMark = readFailMark(service, options);
    const result = readError && !failMark
      ? { state: 'unknown', reason: `cookie を読めなかった（${readError}）`, expiresAt: null, failedAt: null }
      : classifySession({ session, cookies, failMark, now, warnDays });
    const last = describeLastStatus(service, options);
    const age = now - Date.parse(last.checkedAt);
    if (!failMark && age >= 0 && age < DAY_MS) {
      if (last.status === 'expired') Object.assign(result, { state: 'expired', reason: '直近の画面確認でログイン切れ' });
      if (last.status === 'authenticated' && result.state === 'unknown') Object.assign(result, { state: 'valid', reason: '24時間以内に対象口座でのログインを確認' });
      if (last.status === 'blocked') Object.assign(result, { state: 'unknown', reason: '直近の画面確認が中断。自動送信しない' });
    }
    return { service, label: entry.credential?.label ?? service, autoLogin, ...result, recovery: recoveryFor(service, { autoLogin, state: result.state }) };
  });
  return { schemaVersion: 1, generatedAt: new Date(now).toISOString(), warnDays, services };
}

export const preflightAlerts = (result) => result.services.filter((s) => ALERT_STATES.has(s.state));

/** 自動で入り直す対象: 切れた・切れそうで、自動ログインでき、失敗印が無いもの（unknown は入れない） */
export const reloginTargets = (result) => result.services.filter((s) => s.autoLogin && (s.state === 'expired' || s.state === 'expiring'));


/** 通知の 1 文（200 字で切られるので先頭 1 件と件数だけ） */
export function notificationText(alerts) {
  if (!alerts.length) return null;
  const [first, ...rest] = alerts;
  return `${first.label}: ${STATE_LABELS[first.state]}。復旧: ${first.recovery}${rest.length ? ` ほか ${rest.length} 件（${rest.map((a) => a.service).join('・')}）` : ''}`;
}

export function formatPreflight(result) {
  return [
    `# 保存済みセッションの事前確認（cookie の名前と期限だけを読む・期限が近いとみなす日数 ${result.warnDays}）`, '',
    ...result.services.map((s) => `- ${ALERT_STATES.has(s.state) ? 'NG' : s.state === 'unknown' ? '--' : 'OK'} ${s.service}: ${STATE_LABELS[s.state]}${s.expiresAt ? `（${jstLabel(s.expiresAt)} まで）` : ''}・${s.reason}${ALERT_STATES.has(s.state) ? ` → ${s.recovery}` : ''}`),
  ].join('\n');
}
