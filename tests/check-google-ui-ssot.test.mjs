import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { resolveDataset } from '../scripts/lib/datasets.mjs';

const SCRIPT = resolve('scripts/checks/check-google-ui-ssot.mjs');
const write = (root, rel, obj) => {
  const p = join(root, rel);
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, JSON.stringify(obj));
};

function fixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), 'google-ui-ssot-'));
  const run = '2026-10-11T03-29-41Z';
  write(root, 'gsc/ui-last-run.json', { schemaVersion: 3, lastAttempt: { runId: run, complete: true }, lastComplete: { runId: run, complete: true } });
  write(root, 'gsc/ui-history.json', { schemaVersion: 1, channel: 'gsc-ui', runs: [{ runId: run }] });
  write(root, 'gsc/ui-urls.json', {
    schemaVersion: 1, channel: 'gsc-ui',
    units: { 'redirect--allKnownPages': { runId: run, collectedAt: '2026-10-11T03:30:00Z', exportedRows: 1, rows: [{ url: 'https://example.test/a' }] } },
  });
  return root;
}
const run = (root, args = []) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { ...process.env, GOOGLE_CONSOLE_SSOT_ROOT: root } });

test('GSC の画面取得の記録が台帳に宣言されている（DN-0669: 未宣言で mustGet が落ちた）', () => {
  for (const id of ['gsc.ui-urls', 'gsc.ui-history', 'gsc.ui-diff']) {
    assert.ok(resolveDataset(id), `${id} が台帳に無い`);
  }
});

test('GSC の記録がそろっていれば中身を検査して exit 0 になる', () => {
  const root = fixtureRoot();
  try {
    const r = run(root, ['--json']);
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.equal(out.checkedUnits, 1);
    assert.deepEqual(out.errors, []);
    const gsc = out.channels.find((c) => c.channel === 'gsc-ui');
    assert.equal(gsc.unitFiles, 1);
    assert.equal(gsc.historyRuns, 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('記録が何も無ければ exit 1（検査ゼロを合格にしない）', () => {
  const root = mkdtempSync(join(tmpdir(), 'google-ui-ssot-'));
  try {
    const r = run(root, ['--json']);
    assert.equal(r.status, 1);
    assert.ok(JSON.parse(r.stdout).errors.some((m) => /未実施/.test(m)));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('GSC の marker と history の runId が食い違えばexit 1', () => {
  const root = fixtureRoot();
  try {
    write(root, 'gsc/ui-history.json', { schemaVersion: 1, channel: 'gsc-ui', runs: [{ runId: '2026-01-01T00-00-00Z' }] });
    const r = run(root, ['--json']);
    assert.equal(r.status, 1);
    assert.ok(JSON.parse(r.stdout).errors.some((m) => /不一致/.test(m)));
  } finally { rmSync(root, { recursive: true, force: true }); }
});
