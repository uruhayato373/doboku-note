#!/usr/bin/env node
/**
 * todo-release.mjs — claim済みbacklogカードのclaimを解除する（処方箋3）。
 *
 * blocked時・作業中断時に使う。[進行中] を外し claims.json の記録を消す。
 * 理由と再開条件は呼び出し側がbacklogカード本文へ書く（本コマンドはトークンの
 * 付け外しだけを担当し、文章判断はしない）。
 *
 * Usage:
 *   node scripts/ops/todo-release.mjs DN-#### [--reason "..."] [--orphan]
 *
 * exit: 0 成功 / 1 claimされていない・カード不在 / 2 引数不正
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { releaseTask, CLAIMS_PATH } from '../lib/todo-lifecycle.mjs';
import { TODO_ROOT } from '../lib/repository-paths.mjs';

const BACKLOG = join(TODO_ROOT, 'backlog.md');
const argv = process.argv.slice(2);
const id = argv[0];
const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const reason = arg('--reason');
if (argv.includes('--orphan') && (!reason?.trim() || reason.startsWith('--'))) {
  console.error('--orphan には --reason と確認理由が必要です');
  process.exit(2);
}

if (!id || !/^DN-\d{4}$/.test(id)) {
  console.error('使い方: node scripts/ops/todo-release.mjs <DN-####> [--reason "..."] [--orphan]');
  process.exit(2);
}

const backlogText = readFileSync(BACKLOG, 'utf8');
const claimsRaw = existsSync(CLAIMS_PATH) ? readFileSync(CLAIMS_PATH, 'utf8') : null;

const result = releaseTask(backlogText, claimsRaw, id, { reason, orphan: argv.includes('--orphan') });
if (!result.ok) {
  console.error(`FAIL: ${result.error}`);
  process.exit(1);
}

if (result.text !== backlogText) writeFileSync(BACKLOG, result.text, 'utf8');
writeFileSync(CLAIMS_PATH, JSON.stringify(result.claimsStore, null, 2) + '\n', 'utf8');
console.log(`[release] ${id}${reason ? `  reason=${reason}` : ''}`);
console.log('  担当登録を解除しました');
