/**
 * coconala-needs.test.mjs — ニーズの質問の集計（件数と数値だけ・聞いていない期間を需要なしと読まない）を固定する。値は架空
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeNeeds } from '../scripts/lib/coconala-needs.mjs';

const ORDERS = [
  { needs: [{ askedOn: '2026-12-01', answeredOn: '2026-12-02', interest: 'yes', perMonth: 2, acceptablePriceYen: 20000, note: '本文は集計に出さない' }] },
  { needs: [{ askedOn: '2026-12-05', answeredOn: null }] },
  {},
  { needs: [{ askedOn: '2026-12-09', answeredOn: '2026-12-10', interest: 'maybe', perMonth: 1, acceptablePriceYen: 10000 }, { askedOn: '2027-01-03', answeredOn: '2027-01-04', interest: 'no' }] },
];

test('月で絞り、回答済みだけから分布と中央値を出す', () => {
  const s = summarizeNeeds(ORDERS, { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(s.asked, 3);
  assert.equal(s.answered, 2);
  assert.equal(s.unanswered, 1);
  assert.deepEqual(s.interest, { yes: 1, maybe: 1, no: 0, unspecified: 0 });
  assert.deepEqual(s.perMonth, { n: 2, median: 2 });
  assert.deepEqual(s.acceptablePriceYen, { n: 2, median: 15000, min: 10000, max: 20000 });
  assert.equal(s.judged, true);
});

test('補足の文は結果へ出さない', () => {
  assert.ok(!JSON.stringify(summarizeNeeds(ORDERS)).includes('本文'));
});

test('質問が 0 件の期間は judged false（需要なしと読まない）', () => {
  const s = summarizeNeeds(ORDERS, { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(s.asked, 0);
  assert.equal(s.judged, false);
  assert.equal(s.acceptablePriceYen.median, null);
  assert.equal(summarizeNeeds(undefined).asked, 0);
});

test('受注の型は verdict・needs を任意の欄として受け、不正な判定は落とす', async () => {
  const { CoconalaOrders } = await import('../scripts/lib/dataset-schemas.mjs');
  const row = {
    date: '2026-12-01', serviceId: 'coconala-sample', talkroomId: '1', priceYen: 1000, grade: null, status: 'closed',
    replyDueAt: null, deliveredAt: '2026-12-02T10:00:00+09:00', artifacts: [],
  };
  const file = (o) => ({ version: 2, updatedAt: '2026-12-02T10:00:00+09:00', currency: 'JPY', source: 's', privacyNote: 'p', howToUpdate: 'h', schema: {}, orders: [o] });
  const ok = { ...row, verdict: { overall: 'B', axes: { 構成: 'A' } }, needs: [{ askedOn: '2026-12-02', answeredOn: null }] };
  assert.equal(CoconalaOrders.safeParse(file(ok)).success, true);
  assert.equal(CoconalaOrders.safeParse(file(row)).success, true);
  assert.equal(CoconalaOrders.safeParse(file({ ...row, verdict: { overall: 'D' } })).success, false);
});
