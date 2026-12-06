import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeAiCrawler } from '../scripts/lib/ai-crawler-review.mjs';

const r = (month, aiUsers, searchClicks) => ({ month, aiUsers, searchClicks });

test('two bad months in a row ask for a review', () => {
  const v = judgeAiCrawler([r('2026-12', 300, 9000), r('2027-01', 300, 8000), r('2027-02', 250, 7000)]);
  assert.equal(v.state, 'review');
  assert.deepEqual(v.months.map((m) => m.bad), [null, true, true]);
});

test('AI growth or flat clicks in either month keeps it ok', () => {
  assert.equal(judgeAiCrawler([r('2026-12', 300, 9000), r('2027-01', 400, 8000), r('2027-02', 350, 7000)]).state, 'ok');
  assert.equal(judgeAiCrawler([r('2026-12', 300, 9000), r('2027-01', 300, 8000), r('2027-02', 250, 8000)]).state, 'ok');
});

test('a missing month or value is inconclusive, never read as zero', () => {
  assert.equal(judgeAiCrawler([r('2027-01', 300, 8000), r('2027-02', 250, 7000)]).state, 'inconclusive');
  assert.equal(judgeAiCrawler([r('2026-11', 300, 9000), r('2027-01', 300, 8000), r('2027-02', 250, 7000)]).state, 'inconclusive');
  assert.equal(judgeAiCrawler([r('2026-12', null, 9000), r('2027-01', 300, 8000), r('2027-02', 250, 7000)]).state, 'inconclusive');
  assert.equal(judgeAiCrawler([]).state, 'inconclusive');
});

test('year boundary counts as consecutive', () => {
  assert.equal(judgeAiCrawler([r('2026-11', 10, 100), r('2026-12', 10, 90), r('2027-01', 9, 80)]).state, 'review');
});
