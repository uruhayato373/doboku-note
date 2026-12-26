import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSnsFunnel } from '../scripts/lib/sns-funnel.mjs';

const input = (campaigns, clicks = []) => ({ campaigns, clicks, xNames: new Set(['x-a', 'both', 'x-unpublished']), videoNames: new Set(['pack-a', 'both']) });

test('共有プロフィール・媒体の重複は投稿へ割り振らず、定義済みで行の無いものは 0 にしない', () => {
  const r = buildSnsFunnel(input(
    [{ campaign: 'x-a', sessions: 5 }, { campaign: 'pack-a', sessions: 3 }, { campaign: 'both', sessions: 1 }, { campaign: 'bio-link', sessions: 9 }, { campaign: 'ig-entry-w01', sessions: 2 }, { campaign: '(organic)', sessions: 100 }],
    [{ campaign: 'x-a', eventCount: 2 }],
  ));
  assert.deepEqual(r.rows.map((x) => [x.group, x.campaign, x.sessions, x.noteClicks]), [
    ['ambiguous', 'both', 1, 0], ['instagram', 'ig-entry-w01', 2, 0], ['instagram-shared', 'bio-link', 9, 0], ['x', 'x-a', 5, 2], ['youtube', 'pack-a', 3, 0],
  ]);
  assert.equal(r.definedWithoutRows, 1);
});

test('同じキャンペーンの行が 2 つあれば止める', () => {
  assert.throws(() => buildSnsFunnel(input([{ campaign: 'x-a', sessions: 1 }, { campaign: 'x-a', sessions: 1 }])), /二重/);
});
