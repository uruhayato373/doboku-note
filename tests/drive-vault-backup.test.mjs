// 手元にしか無い素材の自動保存と、掃除で消さないための判定（2026-12-28）。
import './lib/isolate-git-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DRIVE_SCAN_ROOTS, decideBackup, mergeManifestRows, unsavedDriveFiles } from '../scripts/lib/drive-vault-backup.mjs';
import { loadDriveConfig, loadDriveManifest } from '../scripts/lib/drive-vault.mjs';
import { classifyWorktree } from '../scripts/lib/disk-hygiene.mjs';

const NOW = Date.parse('2026-12-28T00:00:00Z');
const HOUR = 3_600_000;
const entry = { sha256: 'a', bytes: 10, syncedAt: '2026-12-20T00:00:00Z' };
const file = (over = {}) => ({ group: { regenerable: true }, bytes: 10, mtimeMs: NOW - HOUR, ...over });
const decide = (input) => decideBackup({ now: NOW, ...input });

test('Drive に無い素材は保存し、書き込み中かもしれないものは次の回に送る', () => {
  assert.equal(decide({ file: file() }), 'upload');
  assert.equal(decide({ file: file({ mtimeMs: NOW - 60_000 }) }), 'settling');
  assert.equal(decide({ file: file(), isMain: false }), 'upload', '別の作業コピーにだけある素材も拾う');
});

test('Drive で片付けた中身と同じ手元の写しは上げ直さず、中身が違えば保存する', () => {
  const trashed = [{ sha256: 'a', bytes: 10 }];
  assert.equal(decide({ file: file(), trashed }), 'hash');
  assert.equal(decide({ file: file(), trashed, sha256: 'a' }), 'trashed');
  assert.equal(decide({ file: file(), trashed, sha256: 'b' }), 'upload', '同じパスに作り直した別の中身');
  assert.equal(decide({ file: file({ bytes: 11 }), trashed }), 'upload');
  assert.equal(decide({ file: file(), entry, trashed }), 'hash', '台帳に行があれば台帳で決める');
});

test('作り直した素材は中身を見てから決める。作り直せない素材・書き換えない group は上書きしない', () => {
  assert.equal(decide({ file: file(), entry }), 'hash');
  assert.equal(decide({ file: file(), entry, sha256: 'a' }), 'same');
  assert.equal(decide({ file: file(), entry, sha256: 'b' }), 'upload');
  assert.equal(decide({ file: file({ group: { regenerable: false } }), entry, sha256: 'b' }), 'attention');
  assert.equal(decide({ file: file({ group: { regenerable: true, immutable: true } }), entry, sha256: 'b' }), 'attention');
  assert.equal(decide({ file: file(), entry, sha256: 'b', isMain: false }), 'stale', '作業中の版で本体の控えを上書きしない');
});

test('手元が台帳より古ければ、Drive の新しい版を上書きしない（DN-0770）', () => {
  const old = Date.parse('2026-12-01T00:00:00Z');
  assert.equal(decide({ file: file({ mtimeMs: old }), entry }), 'same');
  assert.equal(decide({ file: file({ mtimeMs: old, bytes: 99 }), entry }), 'stale');
});

test('台帳は変わった行だけを重ね、保存の間に入った他の登録を残す', () => {
  const merged = mergeManifestRows({ a: { v: 1 }, b: { v: 1 } }, { a: { v: 2 }, b: { v: 1 }, c: { v: 1 } }, { a: { v: 1 }, b: { v: 9 }, d: { v: 1 } });
  assert.deepEqual(merged, { a: { v: 2 }, b: { v: 9 }, c: { v: 1 }, d: { v: 1 } });
});

test('走査する根が、台帳にある active な group の置き場を全部含む', () => {
  const active = new Set(loadDriveConfig().groups.filter((g) => g.status === 'active').map((g) => g.id));
  const rows = Object.entries(loadDriveManifest({ hydrate: false }).entries).filter(([, e]) => active.has(e.group));
  assert.ok(rows.length > 1000);
  const outside = rows.map(([rel]) => rel).filter((rel) => !DRIVE_SCAN_ROOTS.some((root) => rel.startsWith(root)));
  assert.deepEqual(outside.slice(0, 5), []);
});

test('ignore 済みで git が拒否しない素材でも、Drive に無ければ worktree を残す', () => {
  const root = mkdtempSync(join(tmpdir(), 'drive-backup-test-'));
  try {
    execFileSync('git', ['init', '-q', root]);
    writeFileSync(join(root, '.gitignore'), '.tmp/\n');
    const rel = '.tmp/video-render/pack/img/01.png';
    mkdirSync(join(root, '.tmp/video-render/pack/img'), { recursive: true });
    writeFileSync(join(root, rel), 'png');
    const cfg = loadDriveConfig();
    assert.deepEqual(unsavedDriveFiles(root, cfg, {}), [rel]);
    assert.deepEqual(unsavedDriveFiles(root, cfg, { [rel]: { bytes: 3 } }), []);
    assert.deepEqual(unsavedDriveFiles(root, cfg, {}, new Map([[rel, [{ bytes: 3 }]]])), [], 'Drive で片付けた写しは掃除を止めない');
    assert.deepEqual(unsavedDriveFiles(root, cfg, {}, new Map([[rel, [{ bytes: 4 }]]])), [rel]);
  } finally { rmSync(root, { recursive: true, force: true }); }
  const facts = { merged: true, inUse: false };
  assert.equal(classifyWorktree({ path: '/w' }, { ...facts, unsavedAssets: ['x.mp4'] }).decision, 'keep-unsaved');
  assert.equal(classifyWorktree({ path: '/w' }, facts).decision, 'remove');
});
