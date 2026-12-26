import test from 'node:test';
import assert from 'node:assert/strict';
import { breakEven, provision, simulateCapacity } from '../scripts/lib/business-scenarios.mjs';

const common = { hoursPerWeek: 6, reserveRatio: 0.2, backlogMinutes: 0, minutes: { first: 90, resubmit: 40, contact: 10 } };

test('通常: 6 時間の 8 割 = 288 分の枠で、新規 1 件 100 分・再提出 1 件 50 分', () => {
  const { rows } = simulateCapacity({ ...common, weeks: [{ orders: 1, resubmits: 0 }, { orders: 1, resubmits: 1 }] });
  assert.deepEqual(rows.map((r) => [r.demand, r.carry, r.acceptable, r.over]), [[100, 0, 2, false], [150, 0, 2, false]]);
});

test('集中: 300 分の週は 12 分、次の 412 分の週は 124 分を翌週へ繰り越す', () => {
  const { rows } = simulateCapacity({ ...common, weeks: [{ orders: 3, resubmits: 0 }, { orders: 3, resubmits: 2 }] });
  assert.deepEqual(rows.map((r) => [r.demand, r.carry, r.acceptable, r.over]), [[300, 12, 2, true], [412, 124, 1, true]]);
});

test('再提出の集中: 再提出だけで 250 分になり、新規は受けられない', () => {
  const { rows } = simulateCapacity({ ...common, weeks: [{ orders: 1, resubmits: 5 }] });
  assert.deepEqual([rows[0].demand, rows[0].carry, rows[0].acceptable], [350, 62, 0]);
});

test('作業時間が未計測なら 0 分とみなさず、足りない項目を返す', () => {
  const r = simulateCapacity({ ...common, minutes: { ...common.minutes, first: null }, weeks: [{ orders: 1, resubmits: 0 }] });
  assert.deepEqual(r, { status: 'missing', missing: ['first'] });
});

test('回収件数は切り上げ。既刊が減る分を引き、利益が 0 以下なら件数を出さない', () => {
  const base = { fixedYen: 0, hours: 8, hourlyYen: 2000, receivedPerUnit: 2500, variablePerUnit: 0, lostPerUnit: 0 };
  assert.equal(breakEven(base).units, 7); // 16,000 ÷ 2,500 = 6.4
  assert.equal(breakEven({ ...base, lostPerUnit: 1500 }).units, 16);
  assert.equal(breakEven({ ...base, lostPerUnit: 2500 }).status, 'no-profit');
  assert.equal(breakEven({ ...base, lostPerUnit: 3000 }).margin, -500);
  assert.deepEqual(breakEven({ ...base, receivedPerUnit: null }).missing, ['receivedPerUnit']);
});

test('研修向け: 更新は固定の時間、問い合わせは人数で増える。時間が受取を超えたら件数を出さない', () => {
  const base = { hourlyYen: 2000, setupHours: 12, hoursPerUpdate: 3, contractHours: 2, receivedPerContract: 20000, receivedPerPerson: 0, people: 30, updatesPerYear: 1, inquiryMinutesPerPerson: 2 };
  // 固定 (12+3)×2,000 = 30,000。1件 20,000 − (2+1)×2,000 = 14,000 → 3件
  assert.equal(provision(base).contracts, 3);
  assert.equal(provision({ ...base, updatesPerYear: 4 }).contracts, 4); // 固定 48,000
  assert.equal(provision({ ...base, people: 60, inquiryMinutesPerPerson: 10 }).status, 'no-profit');
  assert.deepEqual(provision({ ...base, people: null }), { status: 'missing', missing: ['people'] });
});
