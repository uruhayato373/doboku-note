import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createToolCompletion, hasToolResult, trackedTool } from '../src/lib/tool-completion.mjs';

function setup(read) {
  let queued = null;
  const sent = [];
  const t = createToolCompletion({ read, send: (a) => sent.push(a), setTimer: (fn) => { queued = fn; return 1; }, clearTimer: () => { queued = null; } });
  return { t, sent, settle: () => { const fn = queued; queued = null; fn?.(); } };
}

test('専用のイベントがあるツールとツール以外のページは数えない', () => {
  assert.equal(trackedTool('/tools/water-content'), 'water-content');
  for (const p of ['/tools', '/tools/', '/tools/kakomon-quiz', '/tools/kakomon-quiz/print', '/tools/career-check', '/exam/x']) assert.equal(trackedTool(p), null);
});

test('値が出ている欄だけを結果とみなす', () => {
  for (const texts of [['—', '165 kg/m³'], ['取り外せる']]) assert.equal(hasToolResult(texts), true);
  for (const texts of [[], ['—'], [' ', null], ['-']]) assert.equal(hasToolResult(texts), false);
});

test('始めたは最初の操作で 1 回、完了は入力が止まって結果が出たときに 1 回。結果が出なければ完了は送らない', () => {
  let texts = ['—'];
  const { t, sent, settle } = setup(() => texts);
  t.touch(); t.touch();
  settle();
  assert.deepEqual(sent, ['tool_start']);
  texts = ['165'];
  t.touch(); settle();
  t.touch(); settle();
  assert.deepEqual(sent, ['tool_start', 'tool_complete']);
});

test('結果を見る前にページを離れたら、完了は送らない', () => {
  const { t, sent, settle } = setup(() => ['1']);
  t.touch(); t.dispose(); settle();
  assert.deepEqual(sent, ['tool_start']);
});

test('結果の部品に印があり、送るのはツールの名前だけ', () => {
  const parts = readFileSync('src/components/tools/ToolParts.tsx', 'utf8');
  assert.equal(parts.match(/data-tool-result/g).length, 2);
  for (const f of ['calc-steps/CalcStepsClient', 'readiness-check/ReadinessCheckClient', 'cost-structure/CostStructureClient', 'rebar-splice-check/RebarSpliceCheckClient']) {
    assert.match(readFileSync(`src/app/tools/${f}.tsx`, 'utf8'), /data-tool-result/, f);
  }
  const provider = readFileSync('src/components/providers/AnalyticsProvider.tsx', 'utf8');
  assert.match(provider, /send: \(action\) => gtag\.event\(\{ action, category: "tool", label: tool \}\)/);
});
