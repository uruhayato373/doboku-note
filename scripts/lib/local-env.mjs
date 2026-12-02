/**
 * local-env.mjs — スクリプトが環境変数を読み込む唯一の入口（loadLocalEnv）。
 *
 * 読む順（先に値があるものは上書きしない）:
 *   1. process.env（CI は GitHub Secrets をここへ直接渡す）
 *   2. リポジトリ直下の .env.local（秘密ではないローカル設定・移行期の値）
 *   3. OS の資格情報ストア（Mac はキーチェーン）の `doboku-note-env-<変数名>`（credential-store.mjs の readEnvSecret）
 *
 * なぜ要るか: 2026-12-02、Mac の入れ替え後に fetch-ga4-cta-clicks が「GOOGLE_SERVICE_ACCOUNT_KEY_PATH が未設定」で
 * 落ちた。API の秘密は CI だけに置く方針で、手元で叩く手段が無かった。運営者判断で、API の秘密もキーチェーンに置き、
 * 一度登録すれば Mac を替えても `npm run auth:setup` で同じ項目を入れ直すだけにした。
 *
 * サービスアカウントの鍵（GSC・GA4）は JSON 本体を `GOOGLE_SERVICE_ACCOUNT_KEY_JSON` としてキーチェーンに置く。
 * 既存の 12 本は鍵ファイルのパス（GOOGLE_SERVICE_ACCOUNT_KEY_PATH）を読むので、パスが無ければリポジトリの外
 * （Mac: ~/Library/Application Support/doboku-note/credentials/、権限 0600）へ書き出してパスを渡す。CI が Secrets を
 * credentials/ へ書き出すのと同じ形。
 *
 * 罠: 値をログ・例外・引数へ出さない（戻り値の env をそのまま console へ渡さない）。dotenv や自前の .env.local パーサを
 * 各スクリプトに書かない（tests/local-env.test.mjs が止める）。
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from './repository-paths.mjs';
import { readEnvSecret } from './credential-store.mjs';

/**
 * キーチェーンから埋める変数（用途ごと）。auth:setup の一覧と登録の順もこれに従う。
 * 秘密ではない設定（パス・チューニング）は置かない。
 */
export const ENV_SECRET_GROUPS = {
  google: { label: 'GSC・GA4（サービスアカウント）', vars: ['GOOGLE_SERVICE_ACCOUNT_KEY_JSON', 'GA4_PROPERTY_ID'] },
  r2: { label: 'Cloudflare R2', vars: ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_R2_ACCESS_KEY_ID', 'CLOUDFLARE_R2_SECRET_ACCESS_KEY'] },
  cloudflare: { label: 'Cloudflare API', vars: ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ANALYTICS_API_TOKEN', 'CLOUDFLARE_CACHE_PURGE_TOKEN'] },
  youtube: { label: 'YouTube Data / Analytics', vars: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REFRESH_TOKEN', 'YOUTUBE_REPORT_PUBLIC_KEY'] },
  psi: { label: 'PageSpeed Insights', vars: ['PSI_API_KEY'] },
  bing: { label: 'Bing Webmaster', vars: ['BING_WEBMASTER_API_KEY'] },
  gemini: { label: 'Gemini', vars: ['GEMINI_API_KEY'] },
  afb: { label: 'afb 成果 API', vars: ['AFB_API_KEY'] },
  instagram: { label: 'Instagram Graph / Meta', vars: ['IG_GRAPH_ACCESS_TOKEN', 'IG_BUSINESS_ACCOUNT_ID', 'META_APP_ID', 'META_APP_SECRET'] },
  slack: { label: 'Slack 通知', vars: ['SLACK_WEBHOOK_URL'] },
};

export const KEYCHAIN_ENV_VARS = [...new Set(Object.values(ENV_SECRET_GROUPS).flatMap((g) => g.vars))];

/** .env.local の 1 行ずつを読む（KEY=VALUE・前後の空白と囲みの引用符を外す・# の行は飛ばす）。 */
export function parseEnvFile(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
    if (v) out[m[1]] = v;
  }
  return out;
}

/** サービスアカウント鍵を書き出す場所（リポジトリの外）。 */
export function credentialsDir({ platform = process.platform, env = process.env } = {}) {
  if (platform === 'win32') return join(env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'doboku-note', 'credentials');
  return join(homedir(), 'Library', 'Application Support', 'doboku-note', 'credentials');
}

function materializeGoogleKey(env, opts) {
  if (env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH || !env.GOOGLE_SERVICE_ACCOUNT_KEY_JSON) return;
  const dir = credentialsDir(opts);
  const path = join(dir, 'google-service-account.json');
  const body = env.GOOGLE_SERVICE_ACCOUNT_KEY_JSON;
  try { JSON.parse(body); } catch { console.error('[local-env] GOOGLE_SERVICE_ACCOUNT_KEY_JSON が JSON として読めない（キーチェーンの値を確かめる）'); return; }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!existsSync(path) || readFileSync(path, 'utf8') !== body) writeFileSync(path, body, { mode: 0o600 });
  chmodSync(path, 0o600);
  env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = path;
}

let loaded = false;

/**
 * 環境変数を読み込んで process.env（または渡した env）へ足し、その env を返す。1 プロセスで 2 回目以降は何もしない。
 * @param {{ env?: Record<string,string|undefined>, root?: string, keys?: string[], platform?: string, readSecret?: (name: string) => string|null, force?: boolean }} [options]
 */
export function loadLocalEnv({ env = process.env, root = REPO_ROOT, keys = KEYCHAIN_ENV_VARS, platform = process.platform, readSecret, force = false } = {}) {
  if (loaded && env === process.env && !force) return env;
  const file = join(root, '.env.local');
  if (existsSync(file)) {
    for (const [k, v] of Object.entries(parseEnvFile(readFileSync(file, 'utf8')))) if (!env[k]) env[k] = v;
  }
  const read = readSecret ?? ((name) => readEnvSecret(name, { platform, env }));
  for (const k of keys) {
    if (env[k]) continue;
    // 鍵ファイルのパスが既にあれば JSON 本体は読まない（CI・.env.local で渡したとき）
    if (k === 'GOOGLE_SERVICE_ACCOUNT_KEY_JSON' && env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH) continue;
    const v = read(k);
    if (v) env[k] = v;
  }
  materializeGoogleKey(env, { platform, env });
  if (env === process.env) loaded = true;
  return env;
}
