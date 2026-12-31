#!/usr/bin/env node
/**
 * auth-setup.mjs — この PC に要る資格情報（API の秘密とログインの ID/PW）の不足を一覧にし、キーチェーンへ登録する入口。
 *
 * なぜ要るか: 2026-12-02 の Mac 入れ替え後、GA4 の取得が「鍵が未設定」で落ち、ログインも 9 サービスすべて切れていた。
 * 何をどこへ入れれば元に戻るかが散らばっていて、毎回調べ直していた。項目の正本はコードの側にあり、ここはそれを読むだけ:
 *   API の秘密 = scripts/lib/local-env.mjs の ENV_SECRET_GROUPS（項目名 doboku-note-env-<変数名>）
 *   ログイン   = .claude/config/playwright-auth-profiles.json の services.<id>.credential（項目名 doboku-note-auth-<id>）
 *
 * Usage:
 *   npm run auth:setup                                   # 不足の一覧（値は読まない・出さない）。不足があれば exit 1
 *   npm run auth:setup -- --register GA4_PROPERTY_ID     # 1 つ登録（値は端末で伏せ字入力。security の対話）
 *   npm run auth:setup -- --register GOOGLE_SERVICE_ACCOUNT_KEY_JSON --from-file ~/Downloads/key.json
 *   npm run auth:setup -- --register-login coconala      # ログイン ID を聞き、パスワードは伏せ字入力
 *   npm run auth:setup -- --import-env-local             # .env.local にある秘密をキーチェーンへ移す（移したら .env.local の行は消してよい）
 *   npm run auth:setup -- --json
 * 罠: --from-file と --import-env-local は値を security の引数で渡す（一瞬だけプロセス一覧に出る。手元の Mac 専用）。
 *   登録は -U（上書き）。ログインのセッション（Cookie）の状態は別コマンド `npm run auth:status -- --all`、入り直しは `npm run auth:login`。
 * exit: 0 不足なし・登録成功 / 1 不足あり・登録失敗 / 2 引数不正・未対応 OS
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { managedByStats } from '../lib/shared-asp-login.mjs';
import { credentialStoreSupported, envSecretName, hasSecret, loadCredentialRegistry } from '../lib/credential-store.mjs';
import { ENV_SECRET_GROUPS, KEYCHAIN_ENV_VARS, parseEnvFile } from '../lib/local-env.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const args = parseCliArgs({
  register: { type: 'string' },
  'register-login': { type: 'string' },
  'from-file': { type: 'string' },
  'import-env-local': { type: 'boolean' },
  json: { type: 'boolean' },
});

const ENV_LOCAL = join(REPO_ROOT, '.env.local');

function envLocal() {
  return existsSync(ENV_LOCAL) ? parseEnvFile(readFileSync(ENV_LOCAL, 'utf8')) : {};
}

/** 1 行ずつの状態（値は読まない）。 */
export function inventory({ has = (name) => hasSecret(name), fileEnv = envLocal(), env = process.env } = {}) {
  const secrets = Object.entries(ENV_SECRET_GROUPS).flatMap(([group, g]) => g.vars.map((v) => {
    const where = env[v] ? 'env' : fileEnv[v] ? '.env.local' : has(envSecretName(v)) ? 'keychain' : null;
    return { kind: 'secret', group, label: g.label, name: v, item: envSecretName(v), where };
  }));
  const logins = loadCredentialRegistry().map((c) => {
    const shared = c.sharedStoreItem && has(c.sharedStoreItem);
    const own = !shared && c.storeItem && has(c.storeItem);
    return { kind: 'login', name: c.id, label: c.label, item: c.storeItem, where: own ? 'keychain' : shared ? `keychain（共用 ${c.sharedStoreItem}）` : null, autoLogin: c.autoLogin === true };
  });
  return [...secrets, ...logins];
}

function addGeneric(service, account, value) {
  // value が null なら security が端末で伏せ字入力を求める（-w を最後に置く）
  const a = ['add-generic-password', '-U', '-s', service, '-a', account, '-w'];
  if (value != null) a.push(value);
  const r = spawnSync('security', a, { stdio: value == null ? 'inherit' : ['ignore', 'ignore', 'pipe'] });
  if (r.status !== 0) throw new Error(`${service} の登録に失敗した（security exit ${r.status}）`);
}

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return (await rl.question(question)).trim(); } finally { rl.close(); }
}

function printInventory(rows) {
  const missing = rows.filter((r) => !r.where);
  let group = null;
  console.log('## API の秘密（doboku-note-env-<変数名>）');
  for (const r of rows.filter((x) => x.kind === 'secret')) {
    if (r.group !== group) { group = r.group; console.log(`- ${r.label}`); }
    console.log(`    ${r.where ? 'OK ' : 'NG '} ${r.name}${r.where ? `（${r.where}）` : `  → npm run auth:setup -- --register ${r.name}`}`);
  }
  console.log('\n## ログインの ID/パスワード（doboku-note-auth-<サービス>）');
  for (const r of rows.filter((x) => x.kind === 'login')) {
    const note = r.autoLogin ? '' : '（自動ログインしない。登録は任意）';
    console.log(`    ${r.where ? 'OK ' : 'NG '} ${r.name} ${r.label}${r.where ? `（${r.where}）` : `  → npm run auth:setup -- --register-login ${r.name}`}${note}`);
  }
  const needed = missing.filter((r) => r.kind === 'secret' || r.autoLogin);
  console.log(`\n[auth-setup] 項目 ${rows.length} 件を確認・不足 ${needed.length} 件（自動ログインしないサービスの未登録は数えない）`);
  console.log('[auth-setup] ログインのセッションは npm run auth:status -- --all、切れていれば npm run auth:login -- --service <id>');
  return needed.length;
}

async function main() {
  if (!credentialStoreSupported() || process.platform !== 'darwin') {
    console.error('[auth-setup] キーチェーンを使う Mac 専用（Windows は cmdkey /generic:<項目名> /user:<ID> /pass で登録する）');
    process.exit(2);
  }
  if (args.register) {
    const v = args.register;
    if (!KEYCHAIN_ENV_VARS.includes(v)) { console.error(`[auth-setup] ${v} はキーチェーンの対象外（scripts/lib/local-env.mjs の ENV_SECRET_GROUPS）`); process.exit(2); }
    let value = null;
    if (args.fromFile) {
      const raw = readFileSync(args.fromFile.replace(/^~(?=\/)/, process.env.HOME), 'utf8');
      value = v === 'GOOGLE_SERVICE_ACCOUNT_KEY_JSON' ? JSON.stringify(JSON.parse(raw)) : raw.trim();
    } else if (v === 'GOOGLE_SERVICE_ACCOUNT_KEY_JSON') {
      console.error('[auth-setup] 鍵の JSON は --from-file <鍵ファイル> で渡す（複数行は伏せ字入力に貼れない）');
      process.exit(2);
    }
    addGeneric(envSecretName(v), v, value);
    console.log(`[auth-setup] ${envSecretName(v)} を登録した${args.fromFile ? '（元のファイルは消してよい）' : ''}`);
    return;
  }
  if (args.registerLogin) {
    const svc = loadCredentialRegistry().find((c) => c.id === args.registerLogin);
    if (!svc) { console.error(`[auth-setup] ${args.registerLogin} は台帳に無い（.claude/config/playwright-auth-profiles.json）`); process.exit(2); }
    const id = await ask(`${svc.label} のログイン ID（メールアドレス等）: `);
    if (!id) { console.error('[auth-setup] ID が空'); process.exit(2); }
    console.log('続けてパスワードを伏せ字で入力する（security が 2 回聞く）');
    if (svc.id === 'a8' && !id.includes('@')) { console.error('A8 はメールアドレスで登録してください'); process.exit(2); }
    const item = managedByStats(svc.id) ? svc.sharedStoreItem : svc.storeItem;
    addGeneric(item, id, null);
    console.log(`[auth-setup] ${item} を登録した。次は npm run auth:refresh -- --service ${svc.id} か npm run auth:login -- --service ${svc.id}`);
    return;
  }
  if (args.importEnvLocal) {
    const fileEnv = envLocal();
    const targets = KEYCHAIN_ENV_VARS.filter((v) => fileEnv[v]);
    for (const v of targets) addGeneric(envSecretName(v), v, fileEnv[v]);
    console.log(`[auth-setup] .env.local の秘密 ${targets.length} 件をキーチェーンへ登録した（${targets.join(', ') || 'なし'}）。.env.local の該当行は消してよい`);
    return;
  }
  const rows = inventory();
  if (args.json) { console.log(JSON.stringify(rows, null, 2)); return; }
  process.exitCode = printInventory(rows) ? 1 : 0;
}

const isMain = process.argv[1] && process.argv[1].endsWith('auth-setup.mjs');
if (isMain) main().catch((e) => { console.error(`[auth-setup] ${e.message}`); process.exit(1); });
