import test from 'node:test';
import assert from 'node:assert/strict';
import { allocationRows, breakEven, hourlyRemainder, measuredUnits, provision, simulateCapacity } from '../scripts/lib/business-scenarios.mjs';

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

test('1時間当たりの残額は手数料と変動費を引く。作業時間が無ければ出さない', () => {
  const r = hourlyRemainder({ priceYen: 2500, keepRate: 0.78, variableYen: 150, minutes: 90 });
  assert.deepEqual([r.receivedYen, r.remainderYen, r.perHourYen], [1950, 1800, 1200]);
  // 手計算: 単発 2000×0.78÷1h、月額 3000×0.5÷5h、変動費が受取を超える赤字
  const per = (priceYen, keepRate, variableYen, minutes) => hourlyRemainder({ priceYen, keepRate, variableYen, minutes }).perHourYen;
  assert.deepEqual([per(2000, 0.78, 0, 60), per(3000, 0.5, 0, 300), per(1000, 0.5, 800, 30)], [1560, 300, -600]);
  assert.deepEqual(hourlyRemainder({ priceYen: 2500, keepRate: 0.78, variableYen: 0, minutes: null }), { status: 'missing', missing: ['minutes'] });
  assert.equal(hourlyRemainder({ priceYen: 2500, keepRate: 0.78, variableYen: 0, minutes: 0 }).status, 'missing');
});

test('帰属できない受取からは件数を出さない。負の単価は欠測にする', () => {
  const base = { fixedYen: 0, hours: 1, hourlyYen: 2000, receivedPerUnit: 1000, variablePerUnit: 0, lostPerUnit: 0 };
  assert.deepEqual(breakEven({ ...base, attributable: false }), { status: 'unattributable' });
  assert.equal(breakEven({ ...base, receivedPerUnit: -1 }).status, 'missing');
});

test('実務・試験期・通常期を分ける。広告の無い期は欠測、実務の教材は帰属不能', () => {
  const ledger = (month, amountYen, status = 'measured') => ({ month, coverage: { note: { status } }, rows: [{ destination: 'note', count: 2, amountYen }] });
  const units = measuredUnits({
    adRows: [{ page: '/practice/a', totalAdRevenue: 10, screenPageViews: 100 }, { page: '/exam/a', totalAdRevenue: 60, screenPageViews: 200 }],
    adWindow: { startDate: '2026-11-27', endDate: '2026-12-24' },
    ledgers: [ledger('2026-07', 8000), ledger('2026-11', 4000), ledger('2026-12', 99999, 'partial')],
    keepRate: 0.5,
    examDates: ['2026-07-19'],
  });
  assert.deepEqual([units.実務['ad-1000pv'].value, units.通常期['ad-1000pv'].value, units.試験期['ad-1000pv'].value], [100, 300, null]);
  assert.deepEqual([units.試験期['note-sale'].value, units.通常期['note-sale'].value], [2000, 1000]);
  const allocation = { hourlyYen: 1000, candidates: [{ name: 'x', unit: 'note-sale', hours: 4, fixedYen: 0, variablePerUnit: 0, lostPerUnit: 0, assumedReceivedPerUnit: 2000 }] };
  assert.deepEqual(allocationRows(allocation, units).map((r) => [r.period, r.result.status, r.result.units]), [['実務', 'unattributable', undefined], ['試験期', 'ok', 2], ['通常期', 'ok', 4]]);
  assert.equal(allocationRows(allocation, null)[0].result.units, 2);
});
