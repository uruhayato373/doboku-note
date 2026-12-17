import './lib/isolate-git-env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import process from 'node:process';
import { join, resolve } from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';

const SCRIPT = 'scripts/scheduled/gsc-indexing-daily.sh';
const LEDGER = 'ledger.json';

/** 実物の runner を、仮のリポジトリと HOME で動かす（実データとブラウザには触れない）。 */
function sandbox(run) {
  const tmp = mkdtempSync(join(tmpdir(), 'gsc-daily-'));
  const origin = join(tmp, 'origin.git'), repo = join(tmp, 'repo'), home = join(tmp, 'home');
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const put = (path, text) => { mkdirSync(join(repo, path, '..'), { recursive: true }); writeFileSync(join(repo, path), text); };
  try {
    mkdirSync(home);
    git('init', '-q', '--bare', origin); git('clone', '-q', origin, repo); git('-C', repo, 'checkout', '-q', '-b', 'develop');
    for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.invalid'], ['core.hooksPath', '/dev/null']]) git('-C', repo, 'config', k, v);
    put('.gitignore', '/node_modules\n/.claude/worktrees\n/ran\n');
    put(LEDGER, 'committed\n');
    put('scripts/search/gsc-local-routine.mjs', "import { writeFileSync } from 'node:fs'; writeFileSync('ran', 'yes');\n");
    put('scripts/reports/report-automation-failure.mjs', "import { appendFileSync } from 'node:fs'; appendFileSync(process.env.HOME + '/reports', process.argv.slice(2).join(' ') + '\\n');\n");
    cpSync(resolve(SCRIPT), join(repo, SCRIPT));
    mkdirSync(join(repo, 'node_modules'));
    git('-C', repo, 'add', '.gitignore', LEDGER, 'scripts'); git('-C', repo, 'commit', '-qm', 'fixture'); git('-C', repo, 'push', '-q', '-u', 'origin', 'develop');
    const wt = join(repo, '.claude/worktrees/weekly-collect');
    git('-C', repo, 'worktree', 'add', '-q', '--detach', wt, 'origin/develop');
    const env = (extra = {}) => ({ ...process.env, HOME: home, DOBOKU_GSC_WAIT_MAX_SEC: '0', DOBOKU_GSC_WAIT_STEP_SEC: '1', DOBOKU_GSC_BUSY_PATTERN: 'no-such-process-' + tmp, ...extra });
    const start = extra => spawnSync('/bin/bash', [join(repo, SCRIPT)], { env: env(extra), encoding: 'utf8', timeout: 60_000 });
    const reports = () => (existsSync(join(home, 'reports')) ? readFileSync(join(home, 'reports'), 'utf8') : '');
    return run({ tmp, repo, wt, home, git, env, start, reports, ran: () => existsSync(join(wt, 'ran')) });
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

test('同期の未 commit の台帳があれば、何も変更せずに失敗を知らせる（DN-1467）', () => sandbox(({ wt, start, reports, ran }) => {
  writeFileSync(join(wt, LEDGER), '同期の途中の記録\n');
  const result = start();
  assert.equal(result.status, 1, result.stderr);
  assert.equal(readFileSync(join(wt, LEDGER), 'utf8'), '同期の途中の記録\n');
  assert.equal(ran(), false);
  assert.match(reports(), /空かなかった: 作業用コピーに未 commit の変更が 1 件/);
}));

test('未 push の commit があれば捨てない', () => sandbox(({ wt, git, start, ran }) => {
  writeFileSync(join(wt, LEDGER), '同期の記録\n');
  git('-C', wt, 'commit', '-qam', '同期'); const head = git('-C', wt, 'rev-parse', 'HEAD');
  assert.equal(start().status, 1);
  assert.equal(git('-C', wt, 'rev-parse', 'HEAD'), head);
  assert.equal(ran(), false);
}));

test('同期かブラウザが動いている間は始めない', () => sandbox(({ tmp, start, ran }) => {
  const mark = 'busy-mark-' + tmp.split('-').at(-1);
  const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 30000)', mark]);
  try {
    assert.equal(start({ DOBOKU_GSC_BUSY_PATTERN: mark }).status, 1);
    assert.equal(ran(), false);
  } finally { child.kill('SIGKILL'); }
}));

test('同期が記録を push して空いたら、最新の develop に合わせて実行する', () => sandbox(({ repo, wt, git, start, reports, ran }) => {
  writeFileSync(join(wt, LEDGER), '同期の記録\n');
  // runner の 1 回目の待機中に、同期側が commit と push を終える
  const done = spawn('/bin/bash', ['-c', `sleep 1; git -C "$1" commit -qam 同期 && git -C "$1" push -q origin HEAD:develop`, '-', wt], { stdio: 'ignore' });
  const result = start({ DOBOKU_GSC_WAIT_MAX_SEC: '30' });
  done.kill();
  assert.equal(result.status, 0, readFileSync(join(repo, '../home/Library/Logs/doboku-note/gsc-indexing.log'), 'utf8'));
  assert.equal(ran(), true);
  assert.equal(git('-C', wt, 'show', 'HEAD:' + LEDGER), '同期の記録');
  assert.match(reports(), /--resolve/);
}));

test('待っている間に土曜の収集が始まったら、作業用コピーに触れずに譲る', () => sandbox(({ wt, home, start, reports, ran }) => {
  writeFileSync(join(wt, LEDGER), '同期の途中の記録\n');
  const lock = join(home, 'Library/Logs/doboku-note/weekly-review.lock');
  const owner = spawn('/bin/bash', ['-c', 'sleep 1; mkdir -p "$1"; echo $$ > "$1/pid"; exec sleep 30', '-', lock], { stdio: 'ignore' });
  try {
    assert.equal(start({ DOBOKU_GSC_WAIT_MAX_SEC: '20' }).status, 0);
    assert.equal(readFileSync(join(wt, LEDGER), 'utf8'), '同期の途中の記録\n');
    assert.equal(ran(), false);
    assert.equal(reports(), '');
  } finally { owner.kill('SIGKILL'); }
}));
