/**
 * credential-store.mjs — 自動ログイン用の ID / パスワードを OS の資格情報ストアから読む唯一の入口。
 *
 * Mac = キーチェーン（`security`）、Windows = 資格情報マネージャー（Win32 CredRead を PowerShell 5.1 から呼ぶ。
 * 追加モジュール不要）。CI などそれ以外の OS では常に null（CI はログインしない。ログインを要る取得は
 * 土曜の Mac 収集 weekly-collect だけ・DN-0817）。
 * 同じ項目名を両 OS で使うので、呼び出し側は OS を意識しない。stats47 の
 * `scripts/measurement/credential-store.mjs` と同じ読み口（項目名の接頭辞だけが違う）。
 *
 * 登録（オーナーが各マシンで 1 回だけ。値を値なしで指定すると対話入力になる）:
 *   Mac:     security add-generic-password -s doboku-note-auth-<service> -a <ログインID> -w
 *   Windows: cmdkey /generic:doboku-note-auth-<service> /user:<ログインID> /pass
 *
 * 守ること: 戻り値をログ・引数・ファイルへ出さない。読み出しの失敗は理由を問わず null（登録なしと同じ扱い）。
 * 資格情報ストアを直接呼ぶコードをこのファイルの外に書かない。
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { escapeRegExp } from './regexp-escape.mjs';

/**
 * `security find-generic-password` の属性出力からアカウント名を取り出す。
 * ASCII 以外や制御文字を含む値は `"acct"<blob>=0x<16進>  "<エスケープ表示>"` の形で出るので、16進を優先して復号する
 * （2026-09-28 実測: stats47-measurement-a8 がこの形で、引用符の形だけを見ていたため no_credential になった）。
 */
export function parseKeychainAccount(text) {
  const s = String(text ?? '');
  const hex = /"acct"<blob>=0x([0-9A-Fa-f]+)/.exec(s);
  if (hex) return Buffer.from(hex[1], 'hex').toString('utf8').trim() || null;
  const m = /"acct"<blob>="([^"]*)"/.exec(s);
  return m ? m[1] : null;
}

function readMacKeychain(name, exec) {
  const run = (extra) => exec('security', ['find-generic-password', '-s', name, ...extra],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    const user = parseKeychainAccount(run([]));
    const password = run(['-w']).replace(/\n$/, '');
    return user && password ? { user, password } : null;
  } catch { return null; }
}

// 対象名は環境変数で渡す（コマンド文字列へ埋め込まない）。出力は base64 の JSON 1 行で、文字コードの取り違えを避ける。
// 存在確認だけのとき（DOBOKU_CRED_PROBE=1）はパスワードを出力しない。
export const WINDOWS_CRED_READ_SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class DobokuCred {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public struct CREDENTIAL {
    public int Flags; public int Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public int CredentialBlobSize; public IntPtr CredentialBlob; public int Persist;
    public int AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  public static extern bool CredRead(string target, int type, int flags, out IntPtr cred);
  [DllImport("advapi32.dll")]
  public static extern void CredFree(IntPtr cred);
}
"@
$ptr = [IntPtr]::Zero
if (-not [DobokuCred]::CredRead($env:DOBOKU_CRED_TARGET, 1, 0, [ref]$ptr)) { exit 3 }
try {
  if ($env:DOBOKU_CRED_PROBE -eq '1') { [Console]::Out.Write('present'); exit 0 }
  $c = [Runtime.InteropServices.Marshal]::PtrToStructure($ptr, [type][DobokuCred+CREDENTIAL])
  $pw = if ($c.CredentialBlobSize -gt 0) { [Runtime.InteropServices.Marshal]::PtrToStringUni($c.CredentialBlob, $c.CredentialBlobSize / 2) } else { '' }
  $json = @{ user = $c.UserName; password = $pw } | ConvertTo-Json -Compress
  [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($json)))
} finally { [DobokuCred]::CredFree($ptr) }
`;

export function parseWindowsCredOutput(stdout) {
  try {
    const { user, password } = JSON.parse(Buffer.from(String(stdout).trim(), 'base64').toString('utf8'));
    return user && password ? { user, password } : null;
  } catch { return null; }
}

function runWindowsCred(name, exec, probe) {
  return exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', WINDOWS_CRED_READ_SCRIPT], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, DOBOKU_CRED_TARGET: name, DOBOKU_CRED_PROBE: probe ? '1' : '0' },
    windowsHide: true,
  });
}

/**
 * 資格情報ストアの読み出しを止めているか。既定は止めない（Claude Code の予定タスク・セッションからも読む）。
 * `DOBOKU_BLOCK_CREDENTIALS=1` で止める（手元で一時的に自動入力を避けたいときの非常口）。
 * 経緯: 2026-10-01 にエージェントの自動ログインでココナラに失敗印が付き、CLAUDECODE=1 では読まない設計にした。
 * 2026-12-02 の運営者判断で、毎朝・毎週の予定タスクが Claude のセッションで動くため既定を「読む」へ戻した。
 * 凍結の危険がある X・Instagram・Google は台帳（playwright-auth-profiles.json）の autoLogin で別に止めている。
 */
export function credentialsBlocked(env = process.env) {
  return env.DOBOKU_BLOCK_CREDENTIALS === '1';
}

let blockedNoticeShown = false;

/** 1 つの項目名を読む。登録なし・読めない・未対応 OS・読み出し停止中はすべて null。 */
export function readSecret(name, { platform = process.platform, exec = execFileSync, env = process.env } = {}) {
  if (credentialsBlocked(env)) {
    if (!blockedNoticeShown) console.error('[credential-store] DOBOKU_BLOCK_CREDENTIALS=1 のため資格情報ストアを読まない');
    blockedNoticeShown = true;
    return null;
  }
  if (platform === 'darwin') return readMacKeychain(name, exec);
  if (platform === 'win32') {
    try { return parseWindowsCredOutput(runWindowsCred(name, exec, false)); } catch { return null; }
  }
  return null;
}

/** 項目があるかだけを見る（パスワードを取り出さない）。 */
export function hasSecret(name, { platform = process.platform, exec = execFileSync } = {}) {
  try {
    if (platform === 'darwin') {
      exec('security', ['find-generic-password', '-s', name], { stdio: 'ignore' });
      return true;
    }
    if (platform === 'win32') return String(runWindowsCred(name, exec, true)).trim() === 'present';
  } catch { /* 無い */ }
  return false;
}

/** 候補の項目名を優先順に読み、最初に取れたものを返す（source に項目名を入れる）。 */
export function readFirstCredential(names, options = {}) {
  for (const name of names) {
    const cred = readSecret(name, options);
    if (cred) return { ...cred, source: name };
  }
  return null;
}

/**
 * 資格情報の正本（.claude/config/playwright-auth-profiles.json の services.<id>.credential）。
 * @param {string | URL} [path]
 */
export function loadCredentialRegistry(path = new URL('../../.claude/config/playwright-auth-profiles.json', import.meta.url)) {
  const config = JSON.parse(readFileSync(path, 'utf8'));
  return Object.entries(config.services).map(([id, svc]) => ({ id, ...svc.credential }));
}

/** service の ID/PW を手元の PC の資格情報ストア（doboku-note-auth-<service>）から読む。無ければ null。 */
export function readServiceCredential(service, { env = process.env, platform = process.platform, exec = execFileSync } = {}) {
  return readFirstCredential([`doboku-note-auth-${service}`], { platform, exec, env });
}

/** Windows の `cmdkey /list` の出力に項目名があるか（表示言語に依らず `target=<名前>` で照合する）。 */
export function cmdkeyListHas(output, name) {
  const escaped = escapeRegExp(name);
  return new RegExp(`target=${escaped}\\s*$`, 'mi').test(String(output ?? ''));
}

/** `cmdkey /list` の出力から項目のユーザー名（ログイン ID）を読む。英語 `User:`・日本語 `ユーザー:` の両方。 */
export function cmdkeyListUser(output, name) {
  const lines = String(output ?? '').split(/\r?\n/);
  const at = lines.findIndex((l) => cmdkeyListHas(l, name));
  if (at < 0) return null;
  for (let i = at + 1; i < lines.length && lines[i].trim() !== ''; i++) {
    const m = /^\s*(?:User|ユーザー)\s*:\s*(.+?)\s*$/.exec(lines[i]);
    if (m) return m[1];
  }
  return null;
}

/**
 * 項目名ごとに登録の有無とログイン ID を返す（パスワードは取り出さない）。管理画面の一覧用。
 * Windows は `cmdkey /list`（UTF-8）を 1 回だけ、Mac は `security find-generic-password -s`（-w なし）を項目ごとに呼ぶ。
 * 対応外の OS は present=null（不明）。ID は公開リポジトリに書かず、OS の資格情報ストアを正本にする。
 */
export function storedAccounts(names, { platform = process.platform, exec = execFileSync } = {}) {
  const unknown = Object.fromEntries(names.map((n) => [n, { present: null, user: null }]));
  if (platform === 'win32') {
    let out = '';
    // 既定のコードページ（日本語環境は CP932）だと Node で文字化けするので、UTF-8 に切り替えてから呼ぶ
    try { out = exec('cmd', ['/d', '/s', '/c', 'chcp 65001 >nul & cmdkey /list'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); } catch { return unknown; }
    return Object.fromEntries(names.map((n) => [n, { present: cmdkeyListHas(out, n), user: cmdkeyListUser(out, n) }]));
  }
  if (platform === 'darwin') {
    return Object.fromEntries(names.map((n) => {
      try {
        const attrs = exec('security', ['find-generic-password', '-s', n], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        return [n, { present: true, user: parseKeychainAccount(attrs) }];
      } catch { return [n, { present: false, user: null }]; }
    }));
  }
  return unknown;
}

/** 項目名ごとに登録の有無だけを返す（storedAccounts の present）。 */
export function presentSecrets(names, options = {}) {
  return Object.fromEntries(Object.entries(storedAccounts(names, options)).map(([n, v]) => [n, v.present]));
}

/** API の秘密（環境変数 1 つ分）を置く項目名。アカウント欄は変数名、パスワード欄が値。 */
export const ENV_SECRET_PREFIX = 'doboku-note-env-';
export function envSecretName(varName) {
  return `${ENV_SECRET_PREFIX}${varName}`;
}

function readMacPasswordOnly(name, exec) {
  try {
    const out = exec('security', ['find-generic-password', '-s', name, '-w'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const value = String(out).replace(/\n$/, '');
    return value || null;
  } catch { return null; }
}

/**
 * API の秘密を 1 つ読む（項目 doboku-note-env-<VAR> のパスワード欄）。無ければ null。
 * 値はログ・引数・ファイル名へ出さない。読み込みの入口は scripts/lib/local-env.mjs の loadLocalEnv だけ。
 */
export function readEnvSecret(varName, { platform = process.platform, exec = execFileSync, env = process.env } = {}) {
  if (credentialsBlocked(env)) return null;
  const name = envSecretName(varName);
  if (platform === 'darwin') {
    // 16 進で表示される長い値（JSON の鍵など）も -w は生の文字列で返す
    return readMacPasswordOnly(name, exec);
  }
  if (platform === 'win32') {
    try {
      const { password } = JSON.parse(Buffer.from(String(runWindowsCred(name, exec, false)).trim(), 'base64').toString('utf8'));
      return password || null;
    } catch { return null; }
  }
  return null;
}

/** この OS で資格情報ストアを使えるか。 */
export function credentialStoreSupported(platform = process.platform) {
  return platform === 'darwin' || platform === 'win32';
}
