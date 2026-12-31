import test from 'node:test';
import assert from 'node:assert/strict';
import { managedByStats, refreshShared } from '../scripts/lib/shared-asp-login.mjs';

test('共用口座だけを一方に集約する', () => {
  for (const name of ['a8', 'moshimo', 'note', 'kdp', 'coconala']) {
    assert.equal(managedByStats(name, { platform: 'darwin', installed: () => true }), ['a8', 'moshimo'].includes(name));
  }
  assert.equal(managedByStats('a8', { platform: 'darwin', installed: () => false }), false);
});

test('共用の復旧は1回。失敗や別口座の結果を取り込まない', () => {
  for (const status of ['ok', 'locked', 'blocked', 'human_required', 'login_failed', 'no_credential', 'error']) {
    let calls = 0, imports = 0;
    const run = (cmd, args) => {
      calls++;
      assert.equal(args[1], 'a8');
      return { status: status === 'ok' ? 0 : 1, stdout: JSON.stringify({ source: 'a8', status }) };
    };
    const restore = () => { imports++; return { import: true }; };
    assert.equal(refreshShared('a8', {}, { run, restore }), status);
    assert.equal(calls, 1);
    assert.equal(imports, Number(status === 'ok'));
  }
  assert.equal(refreshShared('a8', {}, { run: () => ({ status: 0, stdout: '{"source":"moshimo","status":"ok"}' }) }), 'error');
});
