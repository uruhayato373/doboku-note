#!/usr/bin/env node
/**
 * npm run worktree:new -- <名前> [--branch feature/x] — 作業コピー（worktree）を、テストが通る状態まで 1 回で用意する
 *
 * なぜ要るか: git worktree add だけでは、git に無い生成物（src/config/doc-meta-index.json・public/quiz）と node_modules が無い。
 * 2026-12-28 はこのせいで変更と無関係なテストが 48 件落ち、型検査も止まって、原因の切り分けに時間を使った。
 * 同じ名前の worktree が既にあれば（EnterWorktree で作ったものを含む）、作らずに足りないものだけ用意する。
 *
 * exit: 0 用意できた / 1 途中で失敗した / 2 引数の誤り
 */
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, symlinkSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

/** git に無く、テスト・型検査が読む生成物を作るスクリプト */
export const GENERATORS = ['scripts/build/build-doc-meta-index.mjs', 'scripts/build/build-quiz-data.mjs'];

/** @returns {{ name: string, branch: string } | { error: string }} */
export function planWorktree(argv) {
  const unknown = [];
  const args = parseCliArgs({ branch: { type: 'string' } }, argv, { onUnknown: (a) => { unknown.push(a); } });
  const [name, ...rest] = unknown;
  if (!name || rest.length > 0 || !/^[a-z0-9][a-z0-9-]*$/.test(name)) {
    return { error: '使い方: npm run worktree:new -- <名前（英小文字・数字・ハイフン）> [--branch feature/x]' };
  }
  return { name, branch: args.branch || `feature/${name}` };
}

/** node_modules を本体へのリンクにする。実体やリンクが既にあれば触らない */
export function linkNodeModules(dir, mainRoot) {
  const link = join(dir, 'node_modules');
  if (lstatSync(link, { throwIfNoEntry: false })) return false;
  symlinkSync(relative(dir, join(mainRoot, 'node_modules')), link);
  return true;
}

function main() {
  const plan = planWorktree(process.argv.slice(2));
  if ('error' in plan) {
    console.error(plan.error);
    process.exit(2);
  }
  const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'] });
  // 作業コピーの中から呼ばれても、置き場は本体の下にそろえる
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  const mainRoot = join(common, '..');
  const dir = join(mainRoot, '.claude/worktrees', plan.name);
  const exists = existsSync(join(dir, '.git'));
  if (!exists) {
    run('git', ['fetch', '-q', 'origin', 'develop'], mainRoot);
    run('git', ['worktree', 'add', '-q', '--no-track', '-b', plan.branch, dir, 'origin/develop'], mainRoot);
  }
  linkNodeModules(dir, mainRoot);
  for (const script of GENERATORS) run(process.execPath, [script], dir);
  console.log(`[worktree:new] ✓ ${exists ? '既存の作業コピーを用意した' : `作った（${plan.branch}・origin/develop から）`}: ${dir}`);
}

if (isCliEntry(import.meta.url)) main();
