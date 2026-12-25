import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toDataUrl } from './lib/load-ts.mjs';

const { chooseStudyOffers, partsOf, applicationOpen } = await import(toDataUrl('src/lib/study-selection.ts'));
const { products } = JSON.parse(readFileSync('config/products.json', 'utf8'));
const rows = new Map(products.map(p => [p.id, p]));
function combinations(list) {
  return Array.from({ length: 2 ** list.length }, (_, i) => list.filter((_, j) => i & (1 << j)));
}
test('掲載対象の全組合せで既購入・重複・別資格を除き、不足分をすべてカバーする', () => {
  const groups = [['surveyor','assistant-surveyor'], ['pavement-1','pavement-2']];
  for (const scope of groups) {
    const offers = products.filter(p => scope.includes(p.qualification) && p.channel === 'note' && p.catalog.published &&
      !p.catalog.retiredAt && !p.catalog.shelvedAt).map(p => ({id:p.id, parts:partsOf(rows,p.id)}));
    for (const key of scope) {
      const parts = offers.filter(p => rows.get(p.id).qualification === key && p.parts.length === 1).map(p => p.id);
      assert.ok(parts.length >= 2, key);
      for (const bought of combinations(offers)) {
        const held = new Set(bought.flatMap(p => p.parts));
        for (const wanted of combinations(parts)) {
          const result = chooseStudyOffers(offers, wanted, bought.map(p => p.id));
          assert.deepEqual(result.unavailable, []);
          assert.deepEqual(result.selected.flatMap(p => p.parts).sort(), wanted.filter(id => !held.has(id)).sort());
        }
      }
    }
  }
});
test('午前と午後のセットは午後セットを展開し、計算だけ既購入なら残りの二つを案内する', () => {
  const ids = ['surveyor-gozen-gogo-pack','surveyor-gogo-pack','surveyor-gozen-pdf','surveyor-keisan-20','surveyor-gogo-bunya-magazine'];
  const offers = ids.map(id => ({ id, parts: partsOf(rows,id) }));
  assert.deepEqual(offers[0].parts.sort(),ids.slice(2).sort());
  assert.deepEqual(chooseStudyOffers(offers, ids.slice(2), [ids[3]]).selected.map(o => o.id).sort(),[ids[2],ids[4]].sort());
  assert.deepEqual(chooseStudyOffers([],['missing'],[]).unavailable,['missing']);
  assert.throws(() => partsOf(rows,'missing'));
  assert.throws(() => partsOf(new Map([['a',{includes:['a']}]]),'a'));
});
test('書面と電子の共通受付日の開始から締切日の最後の1ミリ秒まで表示する', () => {
  const start = Date.parse('2026-12-14T00:00:00+09:00');
  const end = Date.parse('2027-01-14T23:59:59+09:00');
  for (const [now, expected] of [[start-1,false],[start,true],[end+999,true],[end+1000,false]]) {
    assert.equal(applicationOpen(now,start,end),expected);
  }
});

test('測量の締切当日23:59は受付中、翌日0:00に切り替わる（日付は試験カレンダーから）', async () => {
  const { loadTsModule } = await import('./lib/load-ts.mjs');
  const dates = await loadTsModule('src/lib/exam-dates.ts');
  const { exams } = JSON.parse(readFileSync('config/exam-calendar.json', 'utf8'));
  // 受付の案内は測量士の日付を使う。測量士補と違う日付になったら案内を分ける必要がある
  for (const key of ['applicationOpen', 'applicationDeadline', 'exam']) {
    assert.equal(exams['assistant-surveyor'].events[key].date, exams.surveyor.events[key].date, key);
  }
  const start = dates.examDayStartUtcMs('surveyor', 'applicationOpen');
  const end = dates.examDayEndUtcMs('surveyor', 'applicationDeadline');
  const lastDay = Date.parse('2027-01-14T23:59:00+09:00');
  const nextDay = Date.parse('2027-01-15T00:00:00+09:00');
  assert.equal(applicationOpen(lastDay, start, end), true);
  assert.equal(applicationOpen(nextDay - 1, start, end), true);
  assert.equal(applicationOpen(nextDay, start, end), false);
  // 締切を過ぎても試験日の表示（本試験前の案内）は残る
  for (const now of [lastDay, nextDay]) {
    assert.equal(dates.beforeExamCatch('surveyor', 'exam', '復習。', now), '5/16の本試験前に、復習。');
  }
});
