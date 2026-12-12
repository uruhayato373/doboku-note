/**
 * coconala-buyers.test.mjs — 伴走台帳（data/coconala/buyers.json）の判定の境界を固定する
 * 数え方・期限の扱い・「台帳に載っていない有効なトークルーム」の検知・実データのスキーマ適合。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  dueMs, isSubscriptionActive, openPromises, remainingQuota, activeTalkrooms,
  unregisteredRooms, subscriptionMismatches, talkroomsMissingFromLog, validateBuyers,
} from '../scripts/lib/coconala-buyers.mjs';
import { CoconalaBuyers } from '../scripts/lib/dataset-schemas.mjs';

const NOW = Date.parse('2026-12-12T12:00:00+09:00');

const buyer = (over = {}) => ({
  buyer: 'B1',
  talkrooms: ['100'],
  subscription: { serviceId: 'x-monthly', talkroomId: '100', periodStart: '2026-12-01', periodEnd: '2027-01-01', quota: { tensaku: { limit: 2, used: 1 }, takuitsuQuestions: null } },
  promises: [],
  ...over,
});

test('dueMs: 日付だけならその日の終わり（JST）・時刻つきはその時刻・不正は null', () => {
  assert.equal(dueMs('2026-12-13'), Date.parse('2026-12-13T23:59:59.999+09:00'));
  assert.equal(dueMs('2026-12-13T22:00+09:00'), Date.parse('2026-12-13T22:00:00+09:00'));
  assert.equal(dueMs(undefined), null);
  assert.equal(dueMs('そのうち'), null);
});

test('openPromises: done は出さない・期限当日中は期限切れにしない・翌日からは切れ', () => {
  const b = buyer({
    promises: [
      { date: '2026-12-01', text: 'done', status: 'done', doneAt: '2026-12-02' },
      { date: '2026-12-01', text: '今日が期限', dueBy: '2026-12-12', status: 'open' },
      { date: '2026-12-01', text: '昨日が期限', dueBy: '2026-12-11', status: 'open' },
      { date: '2026-12-01', text: '継続', standing: true, dueBy: '2020-01-01', status: 'open' },
      { date: '2026-12-01', text: '期限なし', status: 'open' },
    ],
  });
  const r = openPromises([b], NOW);
  assert.deepEqual(r.map((x) => x.promise.text), ['今日が期限', '昨日が期限', '継続', '期限なし']);
  assert.deepEqual(r.map((x) => x.overdue), [false, true, false, false]);
  assert.equal(r[2].hoursLeft, null, '継続の約束は期限を持たない（dueBy があっても無視）');
  assert.ok(r[0].hoursLeft > 0);
});

test('remainingQuota: 残り = limit - used・枠の無い項目は出さない・終了済みの定期は出さない', () => {
  const r = remainingQuota([buyer(), buyer({ buyer: 'B2', subscription: null }), buyer({ buyer: 'B3', subscription: { serviceId: 'y', talkroomId: '100', periodStart: '2026-10-01', periodEnd: '2026-11-01', quota: { tensaku: { limit: 2, used: 2 }, takuitsuQuestions: null } } })], NOW);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].items, [{ key: 'tensaku', label: '添削', limit: 2, used: 1, remaining: 1 }]);
});

test('isSubscriptionActive: periodEnd 当日までは有効・null（未確認）は有効側', () => {
  const sub = (periodEnd) => ({ periodEnd });
  assert.equal(isSubscriptionActive(sub('2026-12-12'), NOW), true);
  assert.equal(isSubscriptionActive(sub('2026-12-11'), NOW), false);
  assert.equal(isSubscriptionActive(sub(null), NOW), true);
  assert.equal(isSubscriptionActive(null, NOW), false);
});

test('activeTalkrooms: snapshot にあれば snapshot が正・無ければ orders.json の status', () => {
  const snap = [{ talkroomId: '1', tab: 'open', serviceId: 'a' }, { talkroomId: '2', tab: 'closed', serviceId: 'b' }];
  const log = [
    { talkroomId: '2', status: 'delivered', serviceId: 'b' },   // snapshot が closed → 無効
    { talkroomId: '3', status: 'received', serviceId: 'c' },    // snapshot に無い・未完了 → 有効
    { talkroomId: '4', status: 'closed', serviceId: 'd' },      // 完了 → 無効
  ];
  assert.deepEqual(activeTalkrooms(snap, log).map((r) => r.talkroomId).sort(), ['1', '3']);
});

test('unregisteredRooms / subscriptionMismatches / talkroomsMissingFromLog', () => {
  const buyers = [buyer({ talkrooms: ['100', '101'], subscription: null })];
  const active = [{ talkroomId: '100', serviceId: 'x-monthly' }, { talkroomId: '999', serviceId: 'z-monthly' }];
  assert.deepEqual(unregisteredRooms(active, buyers).map((r) => r.talkroomId), ['999']);
  assert.deepEqual(subscriptionMismatches(active, buyers), [{ buyer: 'B1', talkroomId: '100', serviceId: 'x-monthly' }]);
  assert.deepEqual(talkroomsMissingFromLog(buyers, [{ talkroomId: '100' }]), [{ buyer: 'B1', talkroomId: '101' }]);
});

test('0 件の台帳では「未登録」が全件出る（0 件で緑にならない）', () => {
  assert.equal(unregisteredRooms([{ talkroomId: '1', serviceId: 'a' }], []).length, 1);
});

test('validateBuyers: 購入者・トークルームの重複と枠の超過を検出', () => {
  const over = buyer({ subscription: { serviceId: 'x', talkroomId: '100', periodStart: '2026-12-01', periodEnd: null, quota: { tensaku: { limit: 2, used: 3 }, takuitsuQuestions: null } } });
  const v = validateBuyers([over, buyer({ talkrooms: ['100'] })]);
  assert.equal(v.length, 3);
  assert.deepEqual(validateBuyers([buyer()]), []);
});

test('data/coconala/buyers.json: スキーマに適合し、実在する購入者を含む', () => {
  const raw = JSON.parse(readFileSync(new URL('../data/coconala/buyers.json', import.meta.url), 'utf-8'));
  const r = CoconalaBuyers.safeParse(raw);
  assert.ok(r.success, r.success ? '' : JSON.stringify(r.error.issues));
  assert.ok(raw.buyers.length >= 2);
  assert.deepEqual(validateBuyers(raw.buyers), []);
});
