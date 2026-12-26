import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LIMITS, TRACKS, elapsedMs, formatDuration, isOver, newTimer, startTimer, stopTimer } from '../src/lib/oral-practice.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

test('建設部門と総監で各3問。掘り下げと振り返りの観点があり、区分名は記事の試問事項にある', () => {
  assert.deepEqual(TRACKS.map((t) => t.questions.length), [3, 3]);
  const articles = { construction: 'pe-construction', comprehensive: 'pe-comprehensive-management' };
  for (const track of TRACKS) {
    const body = readFileSync(join(REPO_ROOT, 'content/site', articles[track.id], 'koutou-shiken/article.mdx'), 'utf8').replaceAll('、', '・');
    for (const q of track.questions) {
      assert.ok(q.question && q.followup && q.points.length >= 3, q.id);
      for (const part of q.area.split('・')) assert.ok(body.includes(part), `${track.id}: ${part}`);
    }
  }
});

test('計測: 停止中は進まず、再開で積み上がる', () => {
  let t = startTimer(newTimer(), 1000);
  assert.equal(elapsedMs(t, 4000), 3000);
  t = stopTimer(t, 4000);
  assert.equal(elapsedMs(t, 60_000), 3000);
  t = startTimer(t, 60_000);
  assert.equal(startTimer(t, 70_000), t);
  assert.equal(elapsedMs(t, 62_000), 5000);
  assert.equal(elapsedMs(t, 0), 3000); // 時計が戻っても減らない
});

test('上限の境界と無制限', () => {
  assert.equal(isOver(119_999, 120), false);
  assert.equal(isOver(120_000, 120), true);
  assert.equal(isOver(10 ** 9, 0), false);
  assert.ok(LIMITS.some((l) => l.value === 0));
  assert.equal(formatDuration(65_999), '1:05');
});
