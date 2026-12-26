import { test } from 'node:test';
import assert from 'node:assert/strict';
import { direction, validateRecord } from '../scripts/lib/business-direction.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const config = direction(REPO_ROOT);
const now = new Date('2027-01-20T00:00:00Z');
const period = { startDate: '2026-12-29', endDate: '2027-01-05' };
const id = 'civil-construction-1/c1-kw-entry-w03-work-and-role/instagram';
const rec = (over = {}) => ({ kind: 'measurement', qualification: 'all', period, channel: 'instagram', subject: `${id}.carousel`, coverage: 'complete', source: '取得 2027-01-06 20:00 Business Suite の画面「保存」', values: { igSaves: 1 }, ...over });
const check = (r, history = []) => validateRecord(r, config, history, now);

test('保存数 0 と欠測（理由つき）は受け、空欄・理由なしの欠測は拒む', () => {
  assert.ok(check(rec({ values: { igSaves: 0 } })));
  assert.ok(check(rec({ coverage: 'partial', source: '欠測理由: 画面に保存数が出ない（取得 2027-01-06）', values: { igSaves: null } })));
  assert.throws(() => check(rec({ values: { igSaves: '' } })), /計測値/);
  assert.throws(() => check(rec({ values: {} })), /計測値がありません/);
  assert.throws(() => check(rec({ values: { igSaves: null } })), /欠測理由/);
});

test('同じ投稿・期間の再入力は訂正先が要り、別形式と別 ID は別の記録になる', () => {
  const history = [{ ...rec(), file: 'data/business/records/measurement-a.json' }];
  assert.throws(() => check(rec({ values: { igSaves: 2 } }), history), /同じ計測/);
  assert.ok(check(rec({ values: { igSaves: 2 }, supersedes: history[0].file }), history));
  assert.ok(check(rec({ subject: `${id}.reel`, values: { igSaves: 1, igReelPlays: 120 } }), history));
  assert.throws(() => check(rec({ values: { igReelPlays: 5 } })), /カルーセルは保存数だけ/);
  assert.throws(() => check(rec({ subject: 'entry-w03' })), /公開台帳の ID/);
});

test('プロフィール経由の値は個別の投稿へ割り振れない', () => {
  const bio = (over) => rec({ channel: 'GA4', source: 'GA4 探索 instagram / social・bio-link', values: { igBioSessions: 4 }, ...over });
  assert.ok(check(bio({ subject: 'igBioSessions' })));
  assert.throws(() => check(bio({ subject: `${id}.reel` })), /割り振れません/);
});
