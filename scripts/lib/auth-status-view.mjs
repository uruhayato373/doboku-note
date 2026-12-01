/**
 * auth:status に足す 4 欄の組み立て（資格情報の有無・自動の入り直し・最後の結果・失敗印）。
 * 正本はすべて既存（registry の credential・keychainServiceNames・metadata の last-status / autologin-failed）。
 * 資格情報は有無だけを見る（hasSecret はパスワードを取り出さない）。値は読まない・出さない。
 */
import { existsSync } from 'node:fs';
import { dirname, basename } from 'node:path';
import { readJsonIf } from './json-io.mjs';
import { execFileSync } from 'node:child_process';
import { agentSession, credentialStoreSupported, hasSecret } from './credential-store.mjs';
import { failMarkPath, keychainServiceNames, lastStatusPath } from './auth-session-refresh.mjs';

const LABEL = { own: '自分の項目', shared: '共用の項目（stats47）', none: '無し', unknown: '未確認' };

/**
 * 資格情報の有無。有る → 自分の項目 / 共用の項目、無い → 無し。
 * 確かめられないときは「未確認」（推測で「無し」にしない）: 対応外の OS、項目名が決まらない、
 * エージェントのセッション（CLAUDECODE=1）で見つからないとき（サンドボックス等で読めない場合と区別できない）。
 */
export function describeCredential(service, entry = {}, { env = process.env, platform = process.platform, exec = execFileSync } = {}) {
  const names = keychainServiceNames(service);
  const own = entry.credential?.storeItem ?? names[0] ?? null;
  const shared = entry.credential?.sharedStoreItem ?? names[1] ?? null;
  const done = (state, item = null) => ({ state, label: LABEL[state], item });
  if (!own && !shared) return done('unknown');
  if (!credentialStoreSupported(platform)) return done('unknown');
  if (own && hasSecret(own, { platform, exec })) return done('own', own);
  if (shared && hasSecret(shared, { platform, exec })) return done('shared', shared);
  return agentSession(env) ? done('unknown') : done('none');
}

export function describeAutoLogin(entry = {}) {
  const cred = entry.credential ?? {};
  const enabled = cred.autoLogin === true;
  return { enabled, label: enabled ? 'する' : 'しない', note: cred.policyNote ?? null };
}

export function describeLastStatus(service, options) {
  const path = lastStatusPath(service, options);
  let data = null;
  try { data = readJsonIf(dirname(path), basename(path)); } catch { /* 壊れていれば欠測 */ }
  return data ? { status: data.status ?? null, checkedAt: data.checkedAt ?? null } : { status: null, checkedAt: null };
}

export function describeFailMark(service, options) {
  return { present: existsSync(failMarkPath(service, options)) };
}

/** 1 サービス分の追加欄。 */
export function authStatusExtras(service, entry, options, probe = {}) {
  return {
    credential: describeCredential(service, entry, probe),
    autoLogin: describeAutoLogin(entry),
    lastStatus: describeLastStatus(service, options),
    failMark: describeFailMark(service, options),
  };
}
