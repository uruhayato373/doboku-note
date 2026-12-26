import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSectionReach } from '../src/lib/section-reach.mjs';

function harness(total) {
  const sent = [];
  return { sent, reach: createSectionReach({ total, send: (label) => sent.push(label) }) };
}

test('H2 の無いページは送らない', () => {
  const h = harness(0);
  h.reach.see(0);
  h.reach.see(-1);
  h.reach.flush();
  assert.deepEqual(h.sent, []);
});

test('途中まで読んだら、いちばん深い順番を送る（上へ戻っても浅くしない）', () => {
  const h = harness(8);
  h.reach.see(0);
  h.reach.see(2);
  h.reach.see(1);
  h.reach.flush();
  assert.deepEqual(h.sent, ['3/8']);
});

test('最後の H2 へ飛んだら総数と同じ。範囲の外の位置は数えない', () => {
  const h = harness(3);
  h.reach.see(2);
  h.reach.see(3);
  h.reach.see(1.5);
  h.reach.flush();
  assert.deepEqual(h.sent, ['3/3']);
});

test('どの H2 にも届かなければ 0 として送る', () => {
  const h = harness(5);
  h.reach.see(-1);
  h.reach.flush();
  assert.deepEqual(h.sent, ['0/5']);
});

test('pagehide と移動が重なっても 1 回だけ。送った後に読み進めても送り直さない', () => {
  const h = harness(4);
  h.reach.see(0);
  h.reach.flush();
  h.reach.see(3);
  h.reach.flush();
  assert.deepEqual(h.sent, ['1/4']);
});
