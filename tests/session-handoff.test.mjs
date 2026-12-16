import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const input = { title: '調査', decision: '優先順を維持', work: '一覧更新', checks: '比較2件', next: '次週再確認', refs: 'DN-0001' };
const session = 'test-session-001';
const prompt = { hook_event_name: 'UserPromptSubmit', session_id: session, prompt: 'PRIVATE' };
const stop = { hook_event_name: 'Stop', session_id: session, last_assistant_message: 'PRIVATE DN-0001 PR #123' };
function fixture(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'dn-session-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const survey = join(home, 'Documents', 'ChatGPT', 'doboku-note');
  const run = (args, data = {}, env = {}, code = 0) => {
    const r = spawnSync(process.execPath, [join(REPO_ROOT, 'scripts/hooks/session-handoff.mjs'), ...args.split(' ')], {
      env: { ...process.env, HOME: home, USERPROFILE: home, CODEX_THREAD_ID: session, DN_SESSION_HANDOFF: '', ...env },
      input: JSON.stringify(data), encoding: 'utf8',
    });
    assert.equal(r.status, code, r.stderr);
    assert.doesNotMatch(r.stdout + r.stderr, /PRIVATE/);
    return r.stdout.trim();
  };
  return { home, survey, run };
}

test('CodexとClaudeの設定が同じ入口を使い、1会話には差分だけが追記される', t => {
  for (const f of ['.claude/settings.json', '.codex/hooks.json']) {
    const { hooks } = JSON.parse(readFileSync(join(REPO_ROOT, f), 'utf8'));
    for (const e of ['UserPromptSubmit', 'Stop']) {
      assert.equal(hooks[e].flatMap(group => group.hooks).filter(h => h.command === 'node scripts/hooks/session-handoff.mjs hook').length, 1);
    }
  }
  const { survey, run } = fixture(t);
  mkdirSync(survey, { recursive: true });
  const key = JSON.parse(run('hook', prompt)).hookSpecificOutput.additionalContext.split(' ').at(-1);
  const path = run('save ' + key, input, { CODEX_THREAD_ID: '' });
  assert.equal(path, join(survey, '引き継ぎ', key + '.md'));
  assert.equal(run('save', input), path);
  assert.equal(run('session ' + session, { ...input, next: '確認済み' }), path);
  assert.equal(run('hook', stop), '');
  const md = readFileSync(path, 'utf8');
  assert.equal(md.match(/^## /gm).length, 2);
  assert.match(md, /次週再確認[\s\S]+確認済み/);
  assert.doesNotMatch(md, /PRIVATE|test-session-001/);
  if (process.platform !== 'win32') assert.equal(statSync(path).mode & 0o777, 0o600);
});

test('別セッションと同日でも分離し、調査フォルダが無ければホーム配下で再発見できる', t => {
  const { run, home } = fixture(t);
  const a = run('save', input);
  const b = run('save', { ...input, title: '別件' }, { CODEX_THREAD_ID: 'another' });
  assert.notEqual(a, b);
  assert.ok(a.startsWith(join(home, '.local')));
  assert.doesNotMatch(readFileSync(a, 'utf8'), /別件/);
  assert.ok([a, b].every(path => run('recent').includes(path)));
});

test('未記録の次のターンは識別番号だけで要補完。Stop再送は重複せず、後日補える', t => {
  const { run } = fixture(t);
  const path = run('save', input);
  run('hook', prompt);
  assert.equal(JSON.parse(run('hook', stop)).decision, 'block');
  assert.match(run('hook', stop), /要補完/);
  assert.ok(run('missing').includes(path));
  assert.equal(run('hook', stop), '');
  run('save', { ...input, decision: '補記した' });
  const md = readFileSync(path, 'utf8');
  assert.equal(md.match(/要補完/g).length, 1);
  assert.equal(run('missing'), '');
  assert.match(md, /DN-0001、PR #123[\s\S]+補記した/);
  assert.doesNotMatch(md, /PRIVATE/);
});

test('入力不備・機密・識別子のパス化を拒否し、ログにも出さない', t => {
  const { run } = fixture(t);
  for (const next of ['', 'PRIVATE@example.test', 'Cookie: PRIVATE', 'https://example.test', 'x\n## PRIVATE', 'x'.repeat(901)]) {
    run('save', { ...input, next }, {}, 1);
  }
  run('save', { ...input, transcript: 'PRIVATE' }, {}, 1);
  run('save ../bad', input, {}, 1);
  assert.equal(run('recent'), '');
});

test('子エージェントのhookと無効時は保存しない', t => {
  const { run, home } = fixture(t);
  run('hook', { ...stop, agent_id: 'child' });
  run('hook', prompt, { DN_SESSION_HANDOFF: 'off' });
  run('save', input, { DN_SESSION_HANDOFF: 'off' });
  assert.equal(existsSync(join(home, '.local')), false);
});

test('Git配下やシンボリックリンク先には出さない', t => {
  const { run, survey, home } = fixture(t);
  mkdirSync(join(survey, '.git'), { recursive: true });
  run('save', input, {}, 1);
  assert.equal(existsSync(join(survey, '引き継ぎ')), false);
  rmSync(join(survey, '.git'), { recursive: true });
  symlinkSync(home, join(survey, '引き継ぎ'), 'junction');
  run('save', input, {}, 1);
});

test('促した後の保存で追記は1回。継続済みStopと入力イベント欠落では止めない', t => {
  const { run } = fixture(t);
  run('hook', prompt);
  assert.match(run('missing'), /未保存/);
  assert.equal(JSON.parse(run('hook', stop)).decision, 'block');
  const path = run('save', input);
  assert.equal(run('hook', { ...stop, stop_hook_active: true }), '');
  assert.doesNotMatch(readFileSync(path, 'utf8'), /要補完/);
  run('hook', prompt);
  assert.match(run('hook', { ...stop, stop_hook_active: true }), /要補完/);
  assert.match(run('hook', { ...stop, session_id: 'no-prompt' }), /要補完/);
});
