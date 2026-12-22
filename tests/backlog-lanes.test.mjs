import { test } from 'node:test';
import assert from 'node:assert/strict';
import { laneOf, scheduleDate, splitLanes } from '../scripts/lib/backlog-lanes.mjs';

const today = '2026-12-22';
const card = (over = {}) => ({ id: 'DN-0001', tier: 'mid', when: '2026-12', wip: false, wait: null, resume: null, due: null, ...over });
const lane = (over, day = today) => laneOf(card(over), day);

test('着手できるものと進行中は今やる、判断と人の手が要る待ちは運営者待ち、先のものは日付待ち', () => {
  assert.equal(lane(), 'now');
  assert.equal(lane({ wip: true, when: '2027-02' }), 'now');
  assert.equal(lane({ tier: 'hold', when: null }), 'operator');
  for (const wait of ['承認', 'ログイン', '外部作業']) assert.equal(lane({ wait, resume: '条件（確認 2027-01-15）' }), 'operator', wait);
  assert.equal(lane({ wait: '観測', resume: '集計後（確認 2026-12-28）' }), 'scheduled');
  assert.equal(lane({ when: '2027-01..2027-03' }), 'scheduled');
  assert.equal(lane({ tier: 'hold', when: '2027-04' }), 'scheduled');
});

test('台帳を書き換えなくても、日付が来れば今やるか運営者待ちへ移る', () => {
  const observing = { wait: '観測', resume: '集計後（確認 2026-12-28）' };
  assert.equal(lane(observing, '2026-12-27'), 'scheduled');
  assert.equal(lane(observing, '2026-12-28'), 'now');
  assert.equal(lane({ ...observing, tier: 'hold' }, '2026-12-28'), 'operator');
  assert.equal(lane({ when: '2027-01' }, '2027-01-01'), 'now');
});

test('確認日のない観測待ちは今やるに混ぜず、日付なしとして最後に並べる', () => {
  const undated = card({ id: 'DN-0002', wait: '観測', resume: '次に落ちたとき' });
  assert.equal(scheduleDate(undated, today), null);
  assert.equal(scheduleDate(card({ when: '2026-11' }), today), null);
  const cards = [undated, card({ id: 'DN-0003', when: '2027-01' }), card({ id: 'DN-0004', wait: '観測', resume: '2026-12-24 の判定' }), card()];
  const lanes = splitLanes(cards, today);
  assert.deepEqual(lanes.scheduled.map(c => c.id), ['DN-0004', 'DN-0003', 'DN-0002']);
  assert.equal(lanes.now.length + lanes.operator.length + lanes.scheduled.length, cards.length);
});
