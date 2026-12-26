import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodMoney } from '../scripts/lib/period-money.mjs';

const period = { startDate: '2026-12-18', endDate: '2026-12-24' };
const sale = (date, price, extra = {}) => ({ date, price, productId: 'p', buyerId: 'b', receipt: `${date}-${price}`, ...extra });
const base = {
  period,
  adRevenue: 12,
  noteSales: { updatedAt: '2026-12-25', sales: [sale('2026-10-01', 1), sale('2026-12-17', 9000), sale('2026-12-18', 500), sale('2026-12-24', 700), sale('2026-12-25', 9000), sale(undefined, 300)] },
  coconalaRevenue: { fetchedAt: '2026-12-25T00:00:00Z', rows: [{ closedAt: '2026-12-20', netYen: 800 }, { closedAt: '2026-12-25', netYen: 100 }] },
  kdpRoyalties: { months: {} },
};
const by = (rows) => Object.fromEntries(rows.map((r) => [r.item, r]));

test('期間の両端を含めて合計し、日付の無い記録は足さずに断る', () => {
  const r = by(periodMoney(base));
  assert.equal(r['note の販売額'].value, 1200);
  assert.match(r['note の販売額'].note, /日付の無い 1 件はこの期間に分けられない/);
  assert.equal(r['ココナラの受取額'].value, 800);
  assert.equal(r['広告収益（GA4 の推定）'].value, 12);
});

test('月ごとにしか無い受取額は、期間の値を作らない', () => {
  const r = by(periodMoney(base));
  for (const item of ['note の受取額', 'KDP の受取額']) {
    assert.equal(r[item].value, null);
    assert.match(r[item].note, /この期間に分けられない/);
  }
});

test('台帳が無い・取得が期間より前は未取得（0 にしない）。途中までなら日付を添える', () => {
  const none = periodMoney({ period, adRevenue: null, noteSales: null, coconalaRevenue: null, kdpRoyalties: null });
  assert.ok(none.every((r) => r.value === null));
  const stale = by(periodMoney({ ...base, noteSales: { ...base.noteSales, updatedAt: '2026-12-01' }, coconalaRevenue: { ...base.coconalaRevenue, fetchedAt: '2026-12-20T00:00:00Z' } }));
  assert.equal(stale['note の販売額'].value, null);
  assert.match(stale['ココナラの受取額'].note, /2026-12-20 までの記録/);
});

test('記録が期間の途中から始まるときは、販売額を出さない', () => {
  const r = by(periodMoney({ ...base, noteSales: { updatedAt: '2026-12-25', sales: [sale('2026-12-20', 500)] } }));
  assert.equal(r['note の販売額'].value, null);
});
