import test from 'node:test';
import assert from 'node:assert/strict';
import { describeCredential, authStatusExtras } from '../scripts/lib/auth-status-view.mjs';
import { loadAuthRegistry } from '../scripts/lib/playwright-auth-profile.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const services = loadAuthRegistry({ cwd: REPO_ROOT }).services;
// security find-generic-password -s <名前>（-w なし）に見立てる。持っている項目だけ成功する
const execWith = (have, calls = []) => (_cmd, args) => {
  calls.push(args);
  if (have.includes(args[args.indexOf('-s') + 1])) return 'SECRET-VALUE-MUST-NOT-APPEAR';
  throw new Error('not found');
};

test('共用の項目（stats47）だけがあるサービスは「共用の項目」と出す', () => {
  const r = describeCredential('a8', services.a8, { env: {}, platform: 'darwin', exec: execWith(['stats47-measurement-a8']) });
  assert.equal(r.state, 'shared');
  assert.equal(r.label, '共用の項目（stats47）');
  assert.equal(describeCredential('a8', services.a8, { env: {}, platform: 'darwin', exec: execWith(['doboku-note-auth-a8', 'stats47-measurement-a8']) }).state, 'own');
  assert.equal(describeCredential('a8', services.a8, { env: {}, platform: 'darwin', exec: execWith([]) }).state, 'none');
});

test('Claude Code のセッションでも資格情報ストアを読むので、見つからなければ「無し」。対応外の OS は「未確認」（2026-12-02）', () => {
  const agent = { CLAUDECODE: '1' };
  assert.equal(describeCredential('a8', services.a8, { env: agent, platform: 'darwin', exec: execWith([]) }).state, 'none');
  assert.equal(describeCredential('a8', services.a8, { env: agent, platform: 'darwin', exec: execWith(['stats47-measurement-a8']) }).state, 'shared');
  assert.equal(describeCredential('a8', services.a8, { env: {}, platform: 'linux', exec: execWith([]) }).state, 'unknown');
});

test('出力に値を含めず、パスワードを取り出す -w も呼ばない。4 欄が揃う', () => {
  const calls = [];
  const extras = authStatusExtras('a8', services.a8, { cwd: REPO_ROOT, repoRoot: REPO_ROOT, overrideRoot: '/nonexistent-auth-root', env: {} },
    { env: {}, platform: 'darwin', exec: execWith(['stats47-measurement-a8'], calls) });
  assert.ok(!JSON.stringify(extras).includes('SECRET-VALUE'));
  assert.ok(calls.every((a) => !a.includes('-w')));
  assert.deepEqual(Object.keys(extras), ['credential', 'autoLogin', 'lastStatus', 'failMark']);
  assert.equal(extras.autoLogin.label, 'する');
  assert.equal(extras.lastStatus.status, null);
  assert.equal(extras.failMark.present, false);
});
