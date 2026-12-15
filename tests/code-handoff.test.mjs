import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handoff } from '../scripts/ops/code-handoff.mjs';
import { ROLE_DEFAULTS } from '../scripts/lib/domain-roles.mjs';

const code = { path: 'scripts/lib/total.mjs', text: 'export const total = xs => xs.reduce((a,b) => a+b);' };
const payload = { goal: '空のリストに対応する', snippets: [code] };
const read = () => JSON.stringify(payload);
const unexpected = () => assert.fail('不要な入力読み出し・外部呼び出し');
const offline = { env: {}, read: unexpected, invoke: unexpected };
const success = { status: 0, stdout: JSON.stringify({
  subtype: 'success', is_error: false, result: 'proposal',
  usage: { input_tokens: 2, cache_creation_input_tokens: 390, cache_read_input_tokens: 0, output_tokens: 24 },
  modelUsage: { 'worker-v1': {} },
}) };

test('計画だけなら入力を読まず、モデル・推論量を既存の役割から選ぶ', () => {
  for (const [mode, role] of Object.entries({ tests: 'runner', implement: 'operator', complex: 'writer', review: 'qa' })) {
    const { plan, result } = handoff([mode], offline);
    assert.equal(result, undefined);
    assert.deepEqual(plan, { mode, role, ...ROLE_DEFAULTS[role], remote: true });
  }
});

test('親で完結する依頼・無効設定・Claudeからの再委任では送信しない', () => {
  for (const [mode, env] of [['local', {}], ['implement', { DN_CODE_HANDOFF: 'off' }], ['review', { CLAUDECODE: '1' }]]) {
    const { plan, result } = handoff([mode, '--run'], { ...offline, env });
    assert.equal(plan.remote, false);
    assert.ok(plan.reason);
    assert.equal(result, undefined);
  }
});

test('不正なモードや --run の曖昧な指定は送信前に止まる', () => {
  for (const args of [[], ['unknown'], ['constructor'], ['tests', '--run=false'], ['--run', 'review'], ['review', '--run', '--run']]) {
    assert.throws(() => handoff(args, offline), /使い方/);
  }
});

test('許可したコード抜粋だけを標準入力から渡し、ツール・シェル・セッション保存を使わない', () => {
  let calls = 0;
  const { result, usage } = handoff(['implement', '--run'], { env: {}, read, invoke(bin, args, options) {
    calls++;
    const value = flag => { assert.ok(args.includes(flag)); return args[args.indexOf(flag) + 1]; };
    assert.equal(value('--model'), ROLE_DEFAULTS.operator.model);
    assert.equal(value('--effort'), ROLE_DEFAULTS.operator.effort);
    assert.equal(value('--tools'), '');
    assert.equal(value('--permission-mode'), 'dontAsk');
    for (const k of ['--safe-mode', '--strict-mcp-config', '--no-session-persistence']) assert.ok(args.includes(k));
    assert.equal(args.join(' ').includes(code.text), false);
    assert.equal(options.shell, false);
    assert.ok(options.timeout > 0 && Number(value('--max-budget-usd')) > 0);
    assert.deepEqual(JSON.parse(options.input), payload);
    return success;
  } });
  assert.equal(calls, 1);
  assert.equal(result, 'proposal');
  assert.deepEqual(usage, { models: ['worker-v1'], input: 2, cacheWrite: 390, cacheRead: 0, output: 24, usd: null });
});

test('範囲外のパス・機密情報らしき文字列・空入力・16 KiB 超は外部に渡さない', () => {
  const cases = [
    '', '{}', 'null', JSON.stringify({ ...payload, log: 'raw' }),
    JSON.stringify({ ...payload, snippets: [] }),
    ...['src/../key.ts', 'scripts/.env.js', 'data/private.ts', 'tests/sample.csv', '/tmp/a.ts', 'src/secret\n.ts'].map(path =>
      JSON.stringify({ ...payload, snippets: [{ ...code, path }] })),
    ...['', 'x@example.com', 'Bearer fake-value', 'api_key = "sample-value"', 'あ'.repeat(5500)].map(text =>
      JSON.stringify({ ...payload, snippets: [{ ...code, text }] })),
  ];
  for (const input of cases) assert.throws(() => handoff(['tests', '--run'], { ...offline, read: () => input }), e => e.safe === true);
});

test('未認証、時間切れ、壊れた応答、空の提案を成功にせず、再試行もログの転記もしない', () => {
  for (const response of [
    { error: new Error('private'), status: null }, { status: 1, stderr: 'private' }, { status: 0, stdout: 'private' },
    ...[{ subtype: 'error' }, { is_error: true }, { result: '  ' }].map(extra =>
      ({ status: 0, stdout: JSON.stringify({ subtype: 'success', result: 'private', ...extra }) })),
  ]) {
    let calls = 0;
    assert.throws(() => handoff(['review', '--run'], { env: {}, read, invoke: () => { calls++; return response; } }),
      e => e.safe === true && !e.message.includes('private'));
    assert.equal(calls, 1);
  }
});
