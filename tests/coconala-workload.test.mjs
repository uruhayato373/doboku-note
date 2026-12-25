/**
 * coconala-workload.test.mjs — 添削の作業時間の集計で、未記入と0分・単発と月額・未返却と期限超過を混ぜないことを固定する
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeWorkload } from '../scripts/lib/coconala-workload.mjs';

const opts = { isMonthly: (o) => o.serviceId === 'm', now: new Date('2026-12-25T12:00:00+09:00') };
const work = (over) => ({ kind: 'first', receivedAt: '2026-12-20T10:00:00+09:00', dueAt: '2026-12-23T10:00:00+09:00', returnedAt: '2026-12-22T10:00:00+09:00', minutes: 40, ...over });
const order = (over) => ({ date: '2026-12-20', serviceId: 's', deliveredAt: null, buyerId: '1', talkroomId: '99', memo: '伏せる', ...over });

test('未記入は 0 分に数えず、中央値にも入れない', () => {
  const g = summarizeWorkload([order({ works: [work({ minutes: 0 }), work({ minutes: 30 }), work({ minutes: 50 }), work({ minutes: null })] })], opts).single;
  assert.deepEqual(g.minutes, { recorded: 3, zero: 1, missing: 1, median: 30 });
});

test('単発と月額を分け、再提出は月額の側だけに数える', () => {
  const r = summarizeWorkload([order({ works: [work()] }), order({ serviceId: 'm', works: [work(), work({ kind: 'resubmit', minutes: 15 })] })], opts);
  assert.deepEqual([r.single.works, r.single.resubmits, r.monthly.works, r.monthly.resubmits], [1, 0, 2, 1]);
});

test('未返却は、期限内・期限超過・期限の記録なしに分ける。返却済みの遅れとも混ぜない', () => {
  const g = summarizeWorkload([order({ works: [
    work({ returnedAt: null, dueAt: '2026-12-26T00:00:00+09:00' }),
    work({ returnedAt: null }),
    work({ returnedAt: null, dueAt: null }),
    work({ returnedAt: '2026-12-23T10:00:00+09:00' }),
    work({ returnedAt: '2026-12-23T10:00:01+09:00' }),
  ] })], opts).single;
  assert.deepEqual(g.open, { withinDue: 1, overdue: 1, dueMissing: 1 });
  assert.deepEqual(g.returned, { onTime: 1, late: 1, dueMissing: 0 });
});

test('実測が 3 本に満たない群は中央値を出さず、判定できないと返す', () => {
  const g = summarizeWorkload([order({ works: [work(), work()] })], opts).single;
  assert.equal(g.minutes.median, null);
  assert.equal(g.judged, false);
});

test('返信期限を過ぎた受注でも、返却期限の記録が無ければ遅れと数えない', () => {
  const g = summarizeWorkload([order({ replyDueAt: '2026-12-21T00:00:00+09:00', deliveredAt: '2026-12-24T00:00:00+09:00', tensakuMinutes: 20 })], opts).single;
  assert.deepEqual(g.returned, { onTime: 0, late: 0, dueMissing: 1 });
});

test('期間は販売日で両端を含めて切り、集計に購入者・取引番号・メモを含めない', () => {
  const r = summarizeWorkload([order({ date: '2026-11-30' }), order({ date: '2026-12-01' }), order({ date: '2026-12-31' })], { ...opts, from: '2026-12-01', to: '2026-12-31' });
  assert.equal(r.single.orders, 2);
  assert.equal(r.single.ordersWithoutWorks, 2);
  assert.doesNotMatch(JSON.stringify(r), /伏せる|99/);
});
