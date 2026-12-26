import test from 'node:test';
import assert from 'node:assert/strict';
import { liveDateOf, splitBookOf, splitReport } from '../scripts/lib/kindle-split.mjs';

const book = (id, live) => ({ id, status: live ? 'live' : 'ready', versionHistory: live ? [{ date: '2026-12-01', change: 'KDP出版申請（審査中）' }, { date: live, change: 'KDP 本棚突合で LIVE 確認' }] : [] });
const month = (rows, extra = {}) => ({ estimated: false, books: rows.map(([bookId, royalty, kenp = 0]) => ({ bookId, royalty, kenp })), total: { royalty: rows.reduce((n, r) => n + r[1], 0) }, ...extra });
const months = {
  '2026-09': month([['c-06', 100], ['c-04', 10], ['A-03', 50]]),
  '2026-10': month([['c-06', 200], ['c-06-r07', 30]]),
  '2026-11': month([['c-06', 270, 20], ['c-01', 90]]),
  '2026-12': month([['c-06', 5], ['c-06-r0608', 40]], { estimated: true }),
  '2027-01': month([['c-06', 1], ['c-06-r0608', 300], ['c-06-r0305', 200]]),
};

test('建設部門二次の本だけを科目へ寄せ、ほかの本（1級土木の施工計画など）は混ぜない', () => {
  assert.deepEqual(splitBookOf('c-06-r0608'), { subject: 'c-06', volume: 'r0608', split: true });
  assert.deepEqual(splitBookOf('c-06'), { subject: 'c-06', volume: 'whole', split: false });
  assert.equal(splitBookOf('c-I').subject, 'c-i');
  assert.equal(splitBookOf('A-03'), null);
  assert.equal(liveDateOf(book('x', '2026-12-22')), '2026-12-22', '審査中の日を発売日にしない');
});

test('旧版・単年・分冊は 1 回ずつ足し、科目とほかの本の和が月の合計と一致する', () => {
  const r = splitReport({ months, books: [], subjects: ['c-06'], today: '2027-02-10' });
  assert.equal(r.rows[1].subjects['c-06'].royalty, 230);
  for (const row of r.rows) assert.equal(row.sum, row.total, row.month);
  assert.equal(r.subjects[0].baseMean, 200);
});

test('片方の巻だけなら判定しない。そろって 28 日までは速報、そろった月は判定に使わない', () => {
  const run = (books, today) => splitReport({ months, books, subjects: ['c-06'], today }).subjects[0];
  assert.equal(run([book('c-06-r0608', '2026-12-22'), book('c-06-r0305')], '2027-02-10').verdict, '両巻がそろっていない');
  const both = [book('c-06-r0608', '2026-12-22'), book('c-06-r0305', '2026-12-29')];
  assert.match(run(both, '2027-01-16').verdict, /速報（確定は 2027-01-26 以降）/);
  const done = run(both, '2027-02-10');
  assert.equal(done.verdict, '比較できる');
  assert.deepEqual(done.after, [{ month: '2027-01', royalty: 501 }]);
});

test('基準の 3 か月がそろわなければ平均を作らない', () => {
  const r = splitReport({ months: { '2026-11': months['2026-11'] }, books: [], subjects: ['c-06'], today: '2027-02-10' });
  assert.equal(r.subjects[0].baseMean, null);
});
