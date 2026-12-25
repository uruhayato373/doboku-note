// tests/sales-comparison.test.mjs — 買い足しの集計・期間比較・同時変更の判定（どれも架空の台帳）
// 守りたい事故: 確定していない月を 0 件と読む／ゲスト・会員・同じ日の複数購入を買い足しに数える／少人数の内訳を出す／
// 価格や収録も変えたのに「説明を変えた効果」と読む／Git のコミット日を公開日として扱う。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { repeatPurchase, suppressSmall } from '../scripts/lib/repeat-purchase.mjs';
import { monthsBetween, priorYearWindow, saleForm, salesByForm, salesByWeeksToExam } from '../scripts/lib/sales-window.mjs';
import { changeLog, concurrentChanges, diffSnapshots, sideOf } from '../scripts/lib/product-change-log.mjs';

const done = (...ms) => Object.fromEntries(ms.map((m) => [m, { finalized: true }]));
const sale = (buyerId, date, productId = 'q1-a', type = 'article', price = 1000) => ({ buyerId, date, productId, type, price });
const deps = { qualificationOf: (s) => (s.productId === 'both' ? 'multiple' : s.productId.split('-')[0]), tierOf: (s) => (s.type === 'article' ? 'single' : s.type) };
const run = (sales, months = done('2026-06', '2026-07', '2026-08', '2026-09')) => repeatPurchase({ sales, months, ...deps });
const at = (r, days) => r.all.find((w) => w.days === days);

test('窓は初回の翌日から N 日目まで（境界の日を含む）', () => {
  const r = run([sale('a', '2026-06-01'), sale('a', '2026-06-08', 'q1-b'), sale('b', '2026-06-01'), sale('b', '2026-06-09', 'q1-b')]);
  assert.deepEqual(at(r, 7), { days: 7, eligible: 2, repeated: 1, waiting: 0 });
  assert.equal(at(r, 30).repeated, 2);
});

test('同じ日の複数購入は買い足しに数えず、形式の順序も決めない', () => {
  const r = run([sale('a', '2026-06-01'), sale('a', '2026-06-01', 'q1-p', 'pack')]);
  assert.equal(at(r, 60).repeated, 0);
  assert.deepEqual(r.transitions, []);
  const later = run([sale('a', '2026-06-01'), sale('a', '2026-06-01', 'q1-p', 'pack'), sale('a', '2026-06-20', 'q1-m', 'magazine')]);
  assert.deepEqual(later.transitions, [{ from: 'mixed', to: 'magazine', count: 1 }]);
});

test('窓の末日が未確定の月に入る人は分母に入れず、打切りとして数える', () => {
  const r = run([sale('a', '2026-07-25'), sale('b', '2026-06-01')], done('2026-06', '2026-07'));
  assert.deepEqual(at(r, 7), { days: 7, eligible: 1, repeated: 0, waiting: 1 });
  const gap = run([sale('a', '2026-06-20')], done('2026-06', '2026-08'));
  assert.equal(at(gap, 60).waiting, 1, '途中の月が欠測なら確定と読まない');
});

test('ゲスト・会員費・複数資格・取得の重複を除き、別の資格は別に数える', () => {
  const r = run([
    sale('guest', '2026-06-01'), sale('guest', '2026-06-05'), sale('a', '2026-06-01', 'q1-m', 'membership'), sale('a', '2026-06-02', 'both'),
    sale('a', '2026-06-03'), sale('a', '2026-06-03'), sale('a', '2026-06-10', 'q2-a'),
  ]);
  assert.deepEqual(r.excluded, { guest: 2, membership: 1, noQualification: 1, duplicate: 1 });
  assert.equal(r.buyers, 2);
  assert.equal(at(r, 60).repeated, 0);
});

test('5 人未満の資格・移り方はまとめ、まとめても 5 人未満なら人数を伏せる', () => {
  const many = Array.from({ length: 6 }, (_, i) => [sale(`u${i}`, '2026-06-01'), sale(`u${i}`, '2026-06-03', 'q1-m', 'magazine')]).flat();
  const r = suppressSmall(run([...many, sale('x', '2026-06-01', 'q2-a'), sale('y', '2026-06-01', 'q3-a')]));
  assert.deepEqual(r.byQualification.map((q) => [q.id, q.buyers]), [['q1', 6], ['other', null]]);
  assert.deepEqual(r.transitions, [{ from: 'single', to: 'magazine', count: 6 }]);
  assert.ok(!JSON.stringify(r).includes('u0'), '購入者の ID を返さない');
});

test('期間比較は形式ごとに数え、未確定の月にかかる期間を途中と返す', () => {
  const sales = [sale('a', '2026-06-01'), sale('b', '2026-06-30', 'q1-r08-set', 'magazine', 2480), sale('c', '2026-07-01')];
  const r = salesByForm({ sales, months: done('2026-06'), window: { startDate: '2026-06-01', endDate: '2026-06-30' }, include: () => true, formOf: (s) => saleForm(s, { id: s.productId, tier: s.type === 'article' ? 'single' : s.type }) });
  assert.deepEqual(r.forms, { single: { count: 1, amountYen: 1000 }, yearSet: { count: 1, amountYen: 2480 } });
  assert.equal(r.complete, true);
  assert.deepEqual(salesByForm({ sales, months: done('2026-06'), window: { startDate: '2026-06-20', endDate: '2026-07-10' }, include: () => true, formOf: () => 'single' }).unsettled, ['2026-07']);
  assert.deepEqual(monthsBetween('2026-11-30', '2027-01-01'), ['2026-11', '2026-12', '2027-01']);
});

test('前年同期は台帳の開始日で切り詰め、当年側も同じ月日から比べる', () => {
  assert.deepEqual(priorYearWindow({ startDate: '2027-05-01', endDate: '2027-07-31' }, '2026-05-11'), { window: { startDate: '2026-05-11', endDate: '2026-07-31' }, truncated: true, current: { startDate: '2027-05-11', endDate: '2027-07-31' } });
  assert.deepEqual(priorYearWindow({ startDate: '2026-12-20', endDate: '2027-01-10' }, '2025-12-25').current, { startDate: '2026-12-25', endDate: '2027-01-10' }, '年をまたいでも当年側の年がずれない');
  assert.equal(priorYearWindow({ startDate: '2027-01-01', endDate: '2027-01-31' }, '2026-05-11').window, null);
});

test('試験までの週数は前日から数え、台帳より前の週・これからの週は未計測', () => {
  const r = salesByWeeksToExam({ sales: [sale('a', '2026-07-19'), sale('b', '2026-07-20')], months: done('2026-07'), examDate: '2026-07-20', weeks: 11, include: () => true, formOf: () => 'single', ledgerFrom: '2026-05-11', today: '2026-12-25' });
  assert.equal(r[0].total.count, 1, '試験日当日は入れない');
  assert.equal(r[9].measured, true);
  assert.equal(r[10].measured, false);
});

// 土質基礎パック（2026-12）の形を写した架空の記録: 説明と収録を同じ頃に変え、2 日後にもう一度収録を足した
const snap = (fetchedAt, notes, over = {}) => ({ fetchedAt, magazines: [{ key: 'm1', sotId: 'pack', name: 'パック', price: 9800, description: 'A', notes: Array.from({ length: notes }, (_, i) => ({ key: `n${i}` })), ...over }] });
const history = [snap('2026-11-20T00:00:00Z', 33), snap('2026-12-19T00:00:00Z', 33), snap('2026-12-22T00:00:00Z', 39, { description: 'B' }), snap('2026-12-24T00:00:00Z', 42, { description: 'B' }), snap('2027-01-25T00:00:00Z', 42, { description: 'B' })];
const windows = { pre: { startDate: '2026-11-24', endDate: '2026-12-21' }, post: { startDate: '2026-12-23', endDate: '2027-01-19' } };
const isPack = (c) => c.productId === 'pack';

test('収録 33→39→42 と説明の変更が重なれば、説明だけの効果と読まない', () => {
  const r = concurrentChanges({ log: changeLog(history), windows, targets: isPack, intended: { kinds: ['description'], day: '2026-12-22' } });
  assert.deepEqual(r.changes.filter((c) => c.kind === 'members').map((c) => [c.from, c.to]), [[33, 39], [39, 42]]);
  assert.equal(r.isolated, false);
  assert.match(r.reasons[0], /収録/);
});

test('改題だけ・ほかの変更なしなら単独。比べる相手にも変更があれば単独と読まない', () => {
  const only = [snap('2026-11-20T00:00:00Z', 33), snap('2026-12-21T16:00:00Z', 33), snap('2026-12-22T10:00:00Z', 33, { name: '新しい題名' }), snap('2027-01-25T00:00:00Z', 33, { name: '新しい題名' })];
  const intended = { kinds: ['title'], day: '2026-12-22' };
  assert.equal(concurrentChanges({ log: changeLog(only), windows, targets: isPack, intended }).isolated, true);
  const withOther = only.map((s, i) => ({ ...s, magazines: [...s.magazines, { key: 'm2', sotId: 'other', name: 'x', price: i < 2 ? 100 : 200, notes: [] }] }));
  const r = concurrentChanges({ log: changeLog(withOther), windows, targets: isPack, controls: (c) => c.productId === 'other', intended });
  assert.equal(r.isolated, false);
  assert.equal(r.controlChanges.length, 1);
});

test('変更日が分からない・記録が足りないときは単独と読まない', () => {
  const sparse = [snap('2026-11-20T00:00:00Z', 33), snap('2027-01-25T00:00:00Z', 39)];
  const r = concurrentChanges({ log: changeLog(sparse), windows, targets: isPack });
  assert.equal(r.changes[0].side, 'unknown');
  assert.equal(r.isolated, false);
  assert.equal(concurrentChanges({ log: changeLog([]), windows, targets: isPack }).isolated, false, '記録 0 件を変更なしと読まない');
  assert.ok(concurrentChanges({ log: changeLog(history.slice(0, 4)), windows, targets: isPack }).gaps.length, '期間の終わりまで記録が届いていない');
});

test('期間の境目: 前の期間の最終日までに見えた変更は前、境目をまたぐ幅は不明', () => {
  const c = (changedAfter, observedBy) => sideOf({ changedAfter, observedBy }, windows);
  assert.equal(c('2026-12-20', '2026-12-21'), 'pre');
  assert.equal(c('2026-12-21', '2026-12-22'), 'unknown');
  assert.equal(c('2026-12-23', '2026-12-24'), 'post');
  assert.equal(c('2026-11-01', '2026-11-23'), 'outside');
});

test('変更日には取得時刻（日本時間）を使い、記事の一覧が無い版を収録の変更と読まない', () => {
  const [c] = diffSnapshots(snap('2026-12-21T16:00:00Z', 33), snap('2026-12-22T16:00:00Z', 39));
  assert.deepEqual([c.changedAfter, c.observedBy], ['2026-12-22', '2026-12-23']);
  assert.deepEqual(diffSnapshots(snap('2026-12-21T00:00:00Z', 33, { notes: undefined }), snap('2026-12-22T00:00:00Z', 39)), []);
});
