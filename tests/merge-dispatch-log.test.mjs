// dispatch-log.json の merge driver（DN-0635）。一時の git リポジトリで、末尾に別々の記録を足した 2 本を合わせる。
import './lib/isolate-git-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';
import { formatJson } from '../scripts/lib/json-io.mjs';
import { mergeDispatchLog } from '../scripts/merge-dispatch-log.mjs';

const LOG = '.claude/state/dispatch/dispatch-log.json';
const e = (id, task = `t-${id}`) => ({ id, at: '2026-10-12', task, outcome: 'done' });
const doc = (...ids) => ({ _doc: 'd', entries: ids.map((i) => e(i)) });

test('mergeDispatchLog: 両側の末尾の記録を残し、同じ記録は 1 件にする', () => {
  const r = mergeDispatchLog(doc('DN-1'), doc('DN-1', 'DN-2', 'DN-4'), doc('DN-1', 'DN-3', 'DN-4'));
  assert.deepEqual(r.merged.entries.map((x) => x.id), ['DN-1', 'DN-2', 'DN-4', 'DN-3']);
});

test('mergeDispatchLog: 取り込む側が祖先の記録を消している／entries が無い／欄が両側で別々なら衝突', () => {
  assert.ok(mergeDispatchLog(doc('DN-1', 'DN-2'), doc('DN-1', 'DN-2'), doc('DN-1')).conflict);
  assert.ok(mergeDispatchLog(doc('DN-1'), { _doc: 'd' }, doc('DN-1')).conflict);
  const b = doc('DN-1');
  assert.ok(mergeDispatchLog(b, { ...b, _doc: 'x' }, { ...b, _doc: 'y' }).conflict);
  assert.equal(mergeDispatchLog(b, b, { ...b, _doc: 'y' }).merged._doc, 'y');
});

const op = (extra = {}) => ({ id: 'DN-9', at: '2026-10-12', task: 'DN-9', outcome: 'done', ...extra });
const sortedJson = (r) => r.merged.entries.map((x) => JSON.stringify(x, Object.keys(x).sort())).sort();
const log = (...entries) => ({ _doc: 'd', entries });

test('mergeDispatchLog: id・at・task が同じでも内容が違う操作（同日同カードの再開と完了）は両方残す', () => {
  const base = log(op({ outcome: 'start' }));
  const ours = log(op({ outcome: 'start' }), op({ outcome: 'reopen' }));
  const theirs = log(op({ outcome: 'start' }), op({ outcome: 'complete' }));
  const r = mergeDispatchLog(base, ours, theirs);
  assert.deepEqual(r.merged.entries.map((x) => x.outcome), ['start', 'reopen', 'complete']);
});

test('mergeDispatchLog: note・session・effectDue のどれか 1 つだけ違う記録も別の記録として残す', () => {
  const base = log();
  const r1 = mergeDispatchLog(base, log(op({ note: 'a' })), log(op({ note: 'b' })));
  assert.equal(r1.merged.entries.length, 2);
  const r2 = mergeDispatchLog(base, log(op({ effectDue: '2026-11-01' })), log(op({ effectDue: '2026-11-08' })));
  assert.equal(r2.merged.entries.length, 2);
  const r3 = mergeDispatchLog(base, log(op({ session: 's1' })), log(op({ session: 's2' })));
  assert.equal(r3.merged.entries.length, 2);
});

test('mergeDispatchLog: 完全一致とキー順だけ違う複製は 1 件', () => {
  const a = op({ changes: { x: 1, y: 2 }, prevention: { p: 1, q: 2 } });
  const b = { prevention: { q: 2, p: 1 }, changes: { y: 2, x: 1 }, outcome: 'done', task: 'DN-9', at: '2026-10-12', id: 'DN-9' };
  assert.equal(mergeDispatchLog(log(), log(a), log(a)).merged.entries.length, 1);
  assert.equal(mergeDispatchLog(log(), log(a), log(b)).merged.entries.length, 1);
});

test('mergeDispatchLog: 祖先の記録を書き換えた場合（こちらだけ・取り込む側だけ・両側で別・両側で同じ）', () => {
  const x = op({ note: 'x' });
  const y = op({ note: 'y' });
  const z = op({ note: 'z' });
  const base = log(x);
  assert.deepEqual(mergeDispatchLog(base, log(y), log(x)).merged.entries, [y]);
  assert.ok(mergeDispatchLog(base, log(x), log(y)).conflict);
  assert.ok(mergeDispatchLog(base, log(y), log(z)).conflict);
  assert.deepEqual(mergeDispatchLog(base, log(y), log(y)).merged.entries, [y]);
});

test('mergeDispatchLog: 統合の向きを逆にしても記録の集合は同じ', () => {
  const base = log(op({ outcome: 'start' }));
  const a = log(op({ outcome: 'start' }), op({ outcome: 'reopen' }), op({ note: 'n1' }));
  const b = log(op({ outcome: 'start' }), op({ outcome: 'complete' }), op({ note: 'n1' }));
  assert.deepEqual(sortedJson(mergeDispatchLog(base, a, b)), sortedJson(mergeDispatchLog(base, b, a)));
});

function git(repo, ...args) {
  return spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' });
}
function commit(repo, ids, msg) {
  writeFileSync(join(repo, LOG), formatJson(doc(...ids)));
  git(repo, 'commit', '-qam', msg);
}
function setup({ register }) {
  const repo = mkdtempSync(join(tmpdir(), 'dispatch-merge-'));
  mkdirSync(join(repo, 'scripts/lib'), { recursive: true });
  mkdirSync(join(repo, '.claude/state/dispatch'), { recursive: true });
  copyFileSync(join(ROOT, 'scripts/merge-dispatch-log.mjs'), join(repo, 'scripts/merge-dispatch-log.mjs'));
  copyFileSync(join(ROOT, 'scripts/lib/json-io.mjs'), join(repo, 'scripts/lib/json-io.mjs'));
  copyFileSync(join(ROOT, 'scripts/lib/cli-run.mjs'), join(repo, 'scripts/lib/cli-run.mjs'));
  git(repo, 'init', '-q', '-b', 'develop');
  const attrs = readFileSync(join(ROOT, '.gitattributes'), 'utf8').split('\n').filter((l) => l.includes('merge=dispatch-log'));
  assert.equal(attrs.length, 1, '.gitattributes に merge=dispatch-log が 1 行ある');
  writeFileSync(join(repo, '.gitattributes'), `${attrs[0]}\n`);
  if (register) git(repo, 'config', 'merge.dispatch-log.driver', 'node scripts/merge-dispatch-log.mjs %O %A %B');
  writeFileSync(join(repo, LOG), formatJson(doc('DN-1')));
  git(repo, 'add', '-A');
  git(repo, 'commit', '-qm', 'base');
  git(repo, 'checkout', '-qb', 'a');
  commit(repo, ['DN-1', 'DN-2'], 'a');
  git(repo, 'checkout', '-q', 'develop');
  git(repo, 'checkout', '-qb', 'b');
  commit(repo, ['DN-1', 'DN-3'], 'b');
  return repo;
}

test('driver 登録あり: 末尾に別々の記録を足した 2 本を合わせても衝突せず、両方の記録が残り書式が保たれる', () => {
  const repo = setup({ register: true });
  try {
    const m = git(repo, 'merge', '--no-edit', 'a');
    assert.equal(m.status, 0, m.stdout + m.stderr);
    const text = readFileSync(join(repo, LOG), 'utf8');
    assert.deepEqual(JSON.parse(text).entries.map((x) => x.id), ['DN-1', 'DN-3', 'DN-2']);
    assert.equal(text, formatJson(JSON.parse(text)));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('driver 登録あり・実の git merge: 祖先＋両側の同日同カードの別操作と effectDue がすべて残り、複製が増えない', () => {
  const repo = setup({ register: true });
  try {
    const w = (ops) => writeFileSync(join(repo, LOG), formatJson(log(...ops)));
    const s = op({ outcome: 'start' });
    git(repo, 'checkout', '-q', 'develop');
    w([s]);
    git(repo, 'commit', '-qam', 'seed');
    git(repo, 'checkout', '-qb', 'c');
    w([s, op({ outcome: 'reopen' }), op({ outcome: 'obs', effectDue: '2026-11-01' })]);
    git(repo, 'commit', '-qam', 'c');
    git(repo, 'checkout', '-q', 'develop');
    git(repo, 'checkout', '-qb', 'd');
    w([s, op({ outcome: 'complete' }), op({ outcome: 'obs', effectDue: '2026-11-08' })]);
    git(repo, 'commit', '-qam', 'd');
    const m = git(repo, 'merge', '--no-edit', 'c');
    assert.equal(m.status, 0, m.stdout + m.stderr);
    const got = JSON.parse(readFileSync(join(repo, LOG), 'utf8')).entries;
    assert.equal(got.length, 5);
    assert.deepEqual(got.map((x) => x.effectDue ?? x.outcome).sort(), ['2026-11-01', '2026-11-08', 'complete', 'reopen', 'start']);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('driver 未登録: 従来どおり衝突として止まり、片方を黙って捨てない', () => {
  const repo = setup({ register: false });
  try {
    const m = git(repo, 'merge', '--no-edit', 'a');
    assert.notEqual(m.status, 0);
    const text = readFileSync(join(repo, LOG), 'utf8');
    assert.match(text, /<<<<<<<|>>>>>>>/);
    assert.ok(text.includes('DN-2') && text.includes('DN-3'));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('driver 登録あり・合わせられない入力は衝突で止まる', () => {
  const repo = setup({ register: true });
  try {
    git(repo, 'checkout', '-q', 'a');
    writeFileSync(join(repo, LOG), '{ broken');
    git(repo, 'commit', '-qam', 'broken');
    git(repo, 'checkout', '-q', 'b');
    const m = git(repo, 'merge', '--no-edit', 'a');
    assert.notEqual(m.status, 0);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('install-pre-commit.mjs が driver を登録する（.gitattributes の merge=dispatch-log と同じ名前）', () => {
  const src = readFileSync(join(ROOT, 'scripts/install-pre-commit.mjs'), 'utf8');
  assert.match(src, /merge\.dispatch-log\.driver/);
  assert.match(src, /merge-dispatch-log\.mjs %O %A %B/);
});
