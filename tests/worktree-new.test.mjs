import './lib/isolate-git-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GENERATORS, linkNodeModules, planWorktree } from '../scripts/ops/worktree-new.mjs';

test('名前からブランチを決め、置き場の外へ出る名前・知らない引数は受けない', () => {
  assert.deepEqual(planWorktree(['fix-a']), { name: 'fix-a', branch: 'feature/fix-a' });
  assert.deepEqual(planWorktree(['fix-a', '--branch', 'fix/b']), { name: 'fix-a', branch: 'fix/b' });
  for (const argv of [[], ['../x'], ['a', 'b'], ['a', '--help'], ['--help']]) assert.ok('error' in planWorktree(argv), argv.join(' '));
});

test('生成物を作るスクリプトが実在する', () => {
  for (const script of GENERATORS) assert.ok(existsSync(script), script);
});

test('node_modules は無いときだけリンクし、既にあるものは触らない', () => {
  const root = mkdtempSync(join(tmpdir(), 'worktree-new-'));
  try {
    const dir = join(root, '.claude/worktrees/a');
    mkdirSync(dir, { recursive: true });
    mkdirSync(join(root, 'node_modules'));
    assert.equal(linkNodeModules(dir, root), true);
    assert.equal(readlinkSync(join(dir, 'node_modules')), '../../../node_modules');
    assert.equal(linkNodeModules(dir, root), false);
    assert.ok(lstatSync(join(dir, 'node_modules')).isSymbolicLink());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('quality-audit は知らない引数で全検査を始めず exit 2 で止まる', () => {
  for (const arg of ['--help', '--cii', 'eslint']) {
    const r = spawnSync(process.execPath, ['scripts/ops/quality-audit.mjs', arg], { encoding: 'utf8', timeout: 20_000 });
    assert.equal(r.status, 2, `${arg}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /知らない引数/);
  }
});
