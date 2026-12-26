import test from 'node:test';
import assert from 'node:assert/strict';
import { overlappingPairs, trafficWindows } from '../scripts/lib/note-traffic-window.mjs';

const w = (startDate, endDate) => ({ label: `${startDate}..${endDate}`, startDate, endDate });
const file = (from, to, rows) => ({ period: { from, to }, fetchedAt: 'x', summary: { pageViews: 100 }, pie: [], rows });
const row = (title, pageViews) => ({ title, pageViews, impressions: 5 });
const targets = [{ id: 'a', title: 'A' }];
const run = (windows, files, extra = {}) => trafficWindows({ windows, files, targets, today: '2027-01-03', ...extra });

test('期間が一致する取得だけを使い、重なる別の期間の記録で埋めない', () => {
  const files = [file('2026-12-07', '2026-12-13', [row('A', 3)]), file('2026-12-14', '2026-12-20', [row('A', 4)])];
  const [ok, lack] = run([w('2026-12-07', '2026-12-13'), w('2026-12-11', '2026-12-17')], files);
  assert.equal(ok.articles[0].pageViews, 3);
  assert.equal(lack.state, 'missing');
  assert.equal(lack.total, null);
  assert.equal(run([w('2026-12-28', '2027-01-03')], files)[0].state, 'running');
});

test('値なし・行なし・同名の記事を 0 件にしない', () => {
  const state = (rows) => run([w('2026-12-07', '2026-12-13')], [file('2026-12-07', '2026-12-13', rows)])[0].articles[0];
  assert.deepEqual([state([row('A', null)]).state, state([]).state, state([row('A', 1), row('A', 2)]).state], ['blank', 'absent', 'ambiguous']);
  assert.equal(state([row('A', null)]).pageViews, null);
  assert.equal(state([row('A', 0)]).pageViews, 0);
});

test('同じ日を含む期間の組と、変更日を含む期間を示す', () => {
  const ws = [w('2026-12-07', '2026-12-13'), w('2026-12-11', '2026-12-17'), w('2026-12-14', '2026-12-20'), w('2026-12-19', '2026-12-25')];
  assert.equal(overlappingPairs(ws).length, 3);
  assert.deepEqual(run(ws, [], { changed: '2026-12-18' }).map((x) => x.mixed), [false, false, true, false]);
});
