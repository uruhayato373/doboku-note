// tests/qualification-receipts.test.mjs
//
// 資格別の受取表（DN-1439）。守りたい事故: 未計測のチャネルを 0 円と出す／分類できない商品を黙って落とす／
// 商品別の台帳が古いまま、月の受取額と合わない表を読む。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, coconalaDelivery, qualificationReceipts } from '../scripts/lib/qualification-receipts.mjs';

const lineup = {
  saleProducts: new Map([['bk-a-pack', { id: 'a-pack', cell: 'qa:first' }], ['b-mag', { id: 'b-mag', cell: 'qb:first' }]]),
  salesRules: [], rules: { note: [], kindle: [{ match: '^a-', cells: ['qa:first'] }], coconala: [{ match: '^coconala-b', cells: ['qb:first'] }] },
};
const products = [{ id: 'a-pack', tier: 'pack' }, { id: 'b-mag', tier: 'magazine' }];
const receipts = (over = {}) => ({ channels: [{ id: 'note', value: 850, status: 'final' }, { id: 'kdp', value: 300, status: 'final' }, { id: 'coconala', value: 70, status: 'final' }].map((c) => ({ ...c, ...over[c.id] })) });
const ledger = {
  month: '2026-11', coverage: { a8: { status: 'measured' }, moshimo: { status: 'partial' } },
  rows: [
    { destination: 'note', productId: 'bk-a-pack', type: 'magazine', count: 1, amountYen: 600 },
    { destination: 'note', productId: 'b-mag', type: 'magazine', count: 2, amountYen: 300 },
    { destination: 'note', productId: 'article:zzz', type: 'article', count: 1, amountYen: 100 },
    { destination: 'amazon', productId: 'kindle-a-01', bookId: 'a-01', count: null, amountYen: 300 },
    { destination: 'coconala', productId: 'coconala-b', count: 1, amountYen: 70 },
    { destination: 'a8', productId: 'x', count: 1, amountYen: 40 },
  ],
};
const build = (over) => qualificationReceipts({ ledger, receipts: receipts(over), lineup, products });

test('手取りを資格へ割り振り、和が月の受取額と一致する。分類できない商品は未帰属の行に残る', () => {
  const v = build();
  const by = Object.fromEntries(v.rows.map((r) => [r.id, r]));
  assert.deepEqual(by.qa.net, { note: 510, kdp: 300, coconala: 0 });
  assert.deepEqual(by.qa.tiers, { pack: { count: 1, grossYen: 600 } });
  assert.deepEqual(by.qb.net, { note: 255, kdp: 0, coconala: 70 });
  assert.equal(by.unclassified.net.note, 85);
  assert.deepEqual(v.unattributed.map((u) => u.productId), ['article:zzz']);
  assert.deepEqual(v.checks.map((c) => c.diff), [0, 0, 0]);
  assert.equal(v.affiliateApprovedYen, 40);
  assert.deepEqual(v.affiliatePartial, ['moshimo']);
});

test('未計測のチャネルは null のまま（0 円にしない）で、照合の対象にもしない', () => {
  const v = build({ kdp: { value: null, status: 'missing' } });
  assert.ok(v.rows.every((r) => r.net.kdp === null));
  assert.equal(v.checks.find((c) => c.channel === 'kdp').diff, null);
});

test('商品別の台帳が古く、月の受取額と合わなければ差が出る', () => {
  assert.equal(build({ kdp: { value: 280 } }).checks.find((c) => c.channel === 'kdp').diff, 20);
});

test('端数は最大の行へ寄せて和を保つ。重みが 0 だけなら割り振らない', () => {
  assert.deepEqual(allocate(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocate(100, [0, 0]), [0, 0]);
});

test('未納品と、返信期限より後の納品を受注の月で数える', () => {
  const orders = [
    { date: '2026-11-01', status: 'closed', replyDueAt: '2026-11-03T00:00+09:00', deliveredAt: '2026-11-02T00:00+09:00' },
    { date: '2026-11-02', status: 'closed', replyDueAt: '2026-11-03T00:00+09:00', deliveredAt: '2026-11-04T00:00+09:00' },
    { date: '2026-11-05', status: 'received', replyDueAt: null, deliveredAt: null },
    { date: '2026-12-01', status: 'received', replyDueAt: null, deliveredAt: null },
  ];
  assert.deepEqual(coconalaDelivery(orders, '2026-11'), { orders: 3, undelivered: 1, late: 1 });
});
