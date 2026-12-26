import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSales, horizonBuckets, periodSales, sameWeeks, seasonBurden, seasonRows } from '../scripts/lib/season-plan.mjs';
import { readDataset } from '../scripts/lib/dataset-io.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const sale = (date, productId, price, extra = {}) => ({ date, productId, price, buyerId: 'u1', receipt: `${date}-${productId}`, ...extra });
const classify = () => 'q';
const period = { startDate: '2027-01-04', endDate: '2027-01-31' };

test('返金は引き、同じ記録の重複は 1 回、同じ人の同じ商品は買い直しとして分ける', () => {
  const first = sale('2027-01-05', 'a', 1000);
  const sales = [sale('2025-01-01', 'z', 1), first, { ...first }, sale('2027-01-06', 'a', 1000), sale('2027-01-07', 'a', 1000, { refunded: true })];
  assert.deepEqual(periodSales({ sales, classify, period }).get('q'), { count: 1, yen: 1000, refunds: 1, rebuys: 1, products: { a: 1 } });
});

test('記録が始まる前の期間は観測なし（0 件にしない）。前年同週は同じ曜日', () => {
  const { current, previousYear } = sameWeeks('2027-02-03');
  assert.deepEqual(current, { startDate: '2027-01-04', endDate: '2027-01-31' });
  assert.deepEqual(previousYear, { startDate: '2026-01-05', endDate: '2026-02-01' });
  const c = compareSales({ sales: [sale('2026-05-01', 'a', 500), sale('2027-01-10', 'a', 500)], classify, today: '2027-02-03', qualifications: ['q', 'r'], keepRate: 0.5 });
  assert.equal(c.rows[0].previousYear, null);
  assert.equal(c.rows[0].expectedNetYen, 250);
  assert.equal(c.rows[1].current.count, 0, '観測した期間の行なしは 0');
  assert.equal(periodSales({ sales: [], classify, period }), null);
});

test('試験日が変われば需要期と判定日も変わり、過ぎた日付は未発表にする', () => {
  const config = {
    targets: [{ qualification: 'q', examEvent: 'exam', productionStartWeeks: 10, ctaSwitchWeeks: 6, peakFromWeeks: 4, peakToWeeks: 1, judgmentDaysAfter: 14 }],
    seasonRows: [{ qualification: 'q', stage: 'written', examEvent: 'exam' }],
  };
  const at = (date) => seasonRows({ config, calendar: { exams: { q: { events: { exam: { date } } } } }, products: [], today: '2027-01-01' })[0];
  assert.deepEqual([at('2027-07-01').peak, at('2027-07-01').judgment], ['2027-06-03〜2027-06-24', '2027-07-15']);
  assert.equal(at('2027-07-08').peak, '2027-06-10〜2027-07-01');
  assert.deepEqual([at('2026-07-01').date, at('2026-07-01').peak, at('2026-07-01').deadline], [null, null, null]);
});

test('重点資格のすべてに行があり、30・60・90日に分かれる', () => {
  const config = readDataset(REPO_ROOT, 'config.revenue-calendar');
  const priority = readDataset(REPO_ROOT, 'config.business-direction').qualifications.map((q) => q.id);
  assert.deepEqual(priority.filter((q) => !config.seasonRows.some((r) => r.qualification === q)), []);
  const b = horizonBuckets(config.horizonItems, '2026-12-26');
  assert.ok(b['30'].length && b['60'].length && b['90'].length);
  assert.equal(b.overdue.length, 0);
});

const burdenInput = {
  measurements: [],
  perHour: [{ name: '診断', productId: 'svc', variableYen: 0, minutes: 90 }, { name: '未計測の診断', productId: 'svc2', variableYen: 0, minutes: null }],
  products: [{ id: 'svc', qualification: 'g', stage: 'second' }, { id: 'svc2', qualification: 'q', stage: 'written' }],
  groups: { g: { members: ['q'] } },
};
const row = { qualification: 'q', stage: 'second' };

test('記録が無ければ試算の仮定を見込みで出し、まとまりの商品も当てる', () => {
  const b = seasonBurden(row, burdenInput);
  assert.deepEqual([b.directCost.text, b.workload.text], ['診断 受注1件 ¥0', '診断 受注1件 1.5 時間']);
  assert.equal(b.basis, '直接費: 見込み／負担: 見込み');
});

test('時間が未計測・対象の仮定なしは未記録（0 時間にしない）', () => {
  assert.equal(seasonBurden({ qualification: 'q', stage: 'written' }, burdenInput).workload.text, '未記録');
  assert.equal(seasonBurden({ qualification: 'r', stage: 'second' }, burdenInput).directCost.text, '未記録');
});

test('資格別の計測記録があれば新しい方を使い、一部の記録は確定にしない。全体の固定費は資格へ分けない', () => {
  const rec = (qualification, endDate, values, coverage = 'complete') => ({ qualification, coverage, values, period: { startDate: '2026-11-01', endDate } });
  const measurements = [rec('q', '2026-10-31', { costYen: 1 }), rec('q', '2026-11-30', { costYen: 1200 }), rec('q', '2026-11-30', { workMinutes: 120 }, 'partial'), rec('all', '2026-12-31', { costYen: 99999 })];
  const b = seasonBurden(row, { ...burdenInput, measurements });
  assert.match(b.directCost.text, /^¥1,200（.*確定）$/);
  assert.match(b.workload.text, /^2 時間（.*一部の記録）$/);
  assert.doesNotMatch(b.directCost.text, /99,999/);
});
