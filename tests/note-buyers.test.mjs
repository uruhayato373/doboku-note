import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachNoteBuyers, toNoteBuyerRows } from '../scripts/lib/note-buyers.mjs';

test('toNoteBuyerRows: ゲストは guest・返金は除く・メンバーシップも拾う', () => {
  const rows = toNoteBuyerRows({
    purchasers: [
      { price: 980, purchased_at: '2026-12-05T14:27:42.000+09:00', is_refund: false, receipt_number: 'a'.repeat(32), content: { name: 'A' }, user: { urlname: 'guest123', is_guest: true } },
      { price: 500, purchased_at: '2026-12-04T01:00:00.000+09:00', is_refund: true, receipt_number: 'b'.repeat(32), content: { name: 'B' }, user: { urlname: 'x', is_guest: false } },
    ],
    subscriptions: [{ price: 1480, subscribed_at: '2026-12-01T09:00:00.000+09:00', refund_at: null, is_refund_data: false, receipt_number: 'c'.repeat(32), content: { name: 'プラン' }, user: { urlname: 'yumebig', is_guest: false } }],
  });
  assert.deepEqual(rows.map((r) => [r.date, r.buyerId]), [['2026-12-05', 'guest'], ['2026-12-01', 'yumebig']]);
});

test('attachNoteBuyers: 題名一致を優先し、同じ日・価格の 2 件を 1 対 1 で当てる', () => {
  const entries = [
    { date: '2026-12-01', title: 'X', price: 500 },
    { date: '2026-12-01', title: 'Y', price: 500 },
    { date: '2026-12-02', title: 'Z', price: 700 },
  ];
  const rows = [
    { date: '2026-12-01', title: 'マガジン・Y', price: 500, buyerId: 'u2', receipt: null },
    { date: '2026-12-01', title: 'X', price: 500, buyerId: 'u1', receipt: null },
  ];
  const r = attachNoteBuyers(entries, rows);
  assert.deepEqual(r.entries.map((e) => e.buyerId), ['u1', 'u2', undefined]);
  assert.equal(r.matched, 2);
  assert.equal(r.unmatchedEntries, 1);
  assert.equal(entries[0].buyerId, undefined, '入力を書き換えない');
});
