// scripts/lib/local-env.mjs（環境変数の唯一の入口）の読み込み順と、各スクリプトが自前で .env.local を読まないことを検査する。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { KEYCHAIN_ENV_VARS, loadLocalEnv, parseEnvFile } from '../scripts/lib/local-env.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { listFiles } from '../scripts/lib/fs-walk.mjs';

test('.env.local の行を読む（引用符・空白・コメント・空値）', () => {
  assert.deepEqual(parseEnvFile('A=1\n# B=2\nC = "x y"\nD=\r\nE=\'z\''), { A: '1', C: 'x y', E: 'z' });
});

test('順序は env → .env.local → キーチェーン。先にある値は上書きしない', () => {
  const root = mkdtempSync(join(tmpdir(), 'local-env-'));
  writeFileSync(join(root, '.env.local'), 'GA4_PROPERTY_ID=from-file\nPSI_API_KEY=from-file\n');
  const asked = [];
  const env = loadLocalEnv({
    env: { PSI_API_KEY: 'from-env' },
    root,
    keys: ['GA4_PROPERTY_ID', 'PSI_API_KEY', 'GEMINI_API_KEY', 'BING_WEBMASTER_API_KEY'],
    readSecret: (k) => { asked.push(k); return k === 'GEMINI_API_KEY' ? 'from-keychain' : null; },
  });
  assert.equal(env.PSI_API_KEY, 'from-env');
  assert.equal(env.GA4_PROPERTY_ID, 'from-file');
  assert.equal(env.GEMINI_API_KEY, 'from-keychain');
  assert.equal(env.BING_WEBMASTER_API_KEY, undefined);
  assert.deepEqual(asked, ['GEMINI_API_KEY', 'BING_WEBMASTER_API_KEY'], '値があるものはキーチェーンを読まない');
});

test('サービスアカウント鍵の JSON はリポジトリの外へ 0600 で書き出し、パスを渡す。パスが既にあれば読まない', () => {
  const root = mkdtempSync(join(tmpdir(), 'local-env-'));
  const local = mkdtempSync(join(tmpdir(), 'local-env-appdata-'));
  const key = JSON.stringify({ type: 'service_account', client_email: 'x@example.iam.gserviceaccount.com' });
  const env = loadLocalEnv({ env: { LOCALAPPDATA: local }, root, platform: 'win32', keys: ['GOOGLE_SERVICE_ACCOUNT_KEY_JSON'], readSecret: () => key });
  assert.ok(env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH.startsWith(local));
  assert.equal(readFileSync(env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH, 'utf8'), key);
  if (process.platform !== 'win32') assert.equal(statSync(env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH).mode & 0o777, 0o600);

  let read = 0;
  const env2 = loadLocalEnv({ env: { GOOGLE_SERVICE_ACCOUNT_KEY_PATH: '/ci/key.json' }, root, keys: ['GOOGLE_SERVICE_ACCOUNT_KEY_JSON'], readSecret: () => { read++; return key; } });
  assert.equal(env2.GOOGLE_SERVICE_ACCOUNT_KEY_PATH, '/ci/key.json');
  assert.equal(read, 0);
});

test('キーチェーンの変数はすべて .env.example に載っている', () => {
  const example = readFileSync(join(REPO_ROOT, '.env.example'), 'utf8');
  for (const k of KEYCHAIN_ENV_VARS) assert.match(example, new RegExp(`^${k}=`, 'm'), `${k} が .env.example に無い`);
});

// 旧い YouTube の CommonJS（oauth-setup / post / update / upload・publish-video-pack）は ESM を同期で読めないので残す
// auth-setup は登録の有無を出すために .env.local を読む（値は出さない）
const LEGACY = new Set(['scripts/lib/local-env.mjs', 'scripts/ops/auth-setup.mjs', 'scripts/youtube/oauth-setup.js', 'scripts/youtube/post.js', 'scripts/youtube/update.js', 'scripts/youtube/upload.js', 'scripts/youtube/publish-video-pack.cjs']);

test('スクリプトは dotenv や自前のパーサで .env.local を読まず loadLocalEnv を使う', () => {
  const bad = [];
  for (const f of listFiles(join(REPO_ROOT, 'scripts'), { ext: ['.mjs', '.cjs', '.js'] })) {
    const rel = relative(REPO_ROOT, f).split('\\').join('/');
    if (LEGACY.has(rel)) continue;
    const src = readFileSync(f, 'utf8');
    if (/from ['"]dotenv['"]|require\(['"]dotenv['"]\)|loadEnvFile\(|['"]\.env\.local['"]/.test(src)) bad.push(rel);
  }
  assert.deepEqual(bad, []);
});
