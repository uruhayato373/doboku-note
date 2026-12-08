import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveParents, slotProblems, qualityProblems } from '../scripts/lib/shorts-release.mjs';

const NOW = Date.parse('2026-11-11T00:00:00Z');
const row = (o) => ({ channel: 'youtube', format: 'longform', status: 'scheduled', platform: { id: 'abcdefghijk' }, ...o });

test('liveParents: 同じ作品の予約済みか公開済みの通常動画だけ（改訂版を含む・外部 ID が要る）', () => {
  const pubs = [
    row({ id: 'e/w/youtube.longform', status: 'uploaded_private' }),
    row({ id: 'e/w/youtube.longform.fix', revisionOf: 'e/w/youtube.longform' }),
    row({ id: 'e/other/youtube.longform' }),
    row({ id: 'e/w/youtube.longform.old', revisionOf: 'e/w/youtube.longform', status: 'stopped' }),
    row({ id: 'e/w/youtube.longform.noid', revisionOf: 'e/w/youtube.longform', platform: {} }),
  ];
  assert.deepEqual(liveParents(pubs, 'e', 'w').map((p) => p.id), ['e/w/youtube.longform.fix']);
});

test('slotProblems: 親の公開より後・余裕 24 時間・同時刻なし・1 日 3 本まで', () => {
  const parent = row({ id: 'e/w/youtube.longform', publishAt: '2026-11-12T11:30:00Z' });
  const pub = { id: 'e/w/youtube.short.k' };
  const pubs = [parent,
    row({ id: 'a', publishAt: '2026-11-13T05:30:00Z' }), row({ id: 'b', publishAt: '2026-11-13T11:30:00Z' }), row({ id: 'c', publishAt: '2026-11-13T00:00:00Z' })];
  assert.deepEqual(slotProblems(pubs, pub, '2026-11-14T14:30:00+09:00', parent, { now: NOW }), []);
  assert.match(slotProblems(pubs, pub, '2026-11-11T14:30:00+09:00', parent, { now: NOW }).join(), /近すぎる/);
  assert.match(slotProblems(pubs, pub, '2026-11-12T14:30:00+09:00', parent, { now: NOW }).join(), /親の通常動画/);
  assert.match(slotProblems(pubs, pub, '2026-11-13T20:30:00+09:00', parent, { now: NOW }).join(), /別の動画/);
  assert.match(slotProblems(pubs, pub, '2026-11-13T22:30:00+09:00', parent, { now: NOW }).join(), /3 本まで/);
  assert.match(slotProblems(pubs, pub, '2026-11-14 14:30', parent, { now: NOW }).join(), /時差つき/);
  // 1 日 4 本（通常動画 2・ショート 2）の方針では 4 本目まで入る（2026-11-12）
  assert.deepEqual(slotProblems(pubs, pub, '2026-11-13T22:30:00+09:00', parent, { now: NOW, dailyMax: 4 }), []);
});

test('qualityProblems: 描画・画面確認・在庫が今の動画のものでなければ止める', () => {
  const sha = 'a'.repeat(64);
  const policy = { audio: { minSimilarity: 0.85, minMaxVolumeDb: -12, maxMaxVolumeDb: -0.1, maxDurationGapSec: 2 } };
  const good = { render: { videoSha256: sha }, screenReview: { verdict: 'pass', videoSha256: sha }, audio: { videoSha256: sha, similarity: 0.95, maxVolumeDb: -5, durationGapSec: 0 }, stock: { cloudVerified: true } };
  assert.deepEqual(qualityProblems(good, sha, policy), []);
  assert.match(qualityProblems({ ...good, screenReview: { verdict: 'pass', videoSha256: 'b'.repeat(64) } }, sha, policy).join(), /画面確認/);
  assert.match(qualityProblems({ ...good, stock: undefined }, sha, policy).join(), /在庫/);
});

test('retimeDecision: 公開日時を過ぎた投稿済みのショートに空き枠を付け直す。衝突・先の日時・人の承認は止める（DN-1354）', async () => {
  const { retimeDecision } = await import('../scripts/lib/shorts-release.mjs');
  const now = Date.parse('2026-12-08T03:00:00Z');
  const policy = { minLeadHours: 24, maxPublishPerDay: 4, shorts: { autoApprove: true, timesJst: ['07:30', '17:30'], maxPerDay: 2 } };
  const parent = row({ id: 'e/w/youtube.longform', status: 'published', publishAt: '2026-11-15T03:15:00Z' });
  const short = (o) => ({ id: 'e/w/youtube.short.k', channel: 'youtube', format: 'short', variant: 'k', status: 'uploaded_private', relatedTo: parent.id,
    platform: { id: 'ZZZZZZZZZZZ' }, publishAt: '2026-11-22T22:30:00Z', approval: { by: 'policy' }, ...o });
  const expired = short({});
  const ok = retimeDecision([parent, expired], expired, { policy, now });
  assert.equal(ok.publishAt, '2026-12-09T08:30:00Z', '24 時間後以降の最初のショートの枠（17:30 JST）');
  // 空き枠の選び方は、同じ時刻・1 日の上限を避ける
  const taken = row({ id: 'x', format: 'short', publishAt: '2026-12-09T08:30:00Z' });
  assert.notEqual(retimeDecision([parent, expired, taken], expired, { policy, now }).publishAt, '2026-12-09T08:30:00Z');
  // 指定した日時が衝突すれば止まる
  assert.throws(() => retimeDecision([parent, expired, taken], expired, { policy, now, publishAt: '2026-12-09T08:30:00Z' }), /別の動画/);
  assert.throws(() => retimeDecision([parent, expired], expired, { policy, now, publishAt: '2026-12-08T08:30:00Z' }), /近すぎる/);
  // 先の日時の行・予約済み・人の承認・承認が合わない行は付け直さない
  const future = short({ publishAt: '2026-12-20T08:30:00Z' });
  assert.throws(() => retimeDecision([parent, future], future, { policy, now }), /まだ先/);
  const scheduled = short({ status: 'scheduled' });
  assert.throws(() => retimeDecision([parent, scheduled], scheduled, { policy, now }), /uploaded_private/);
  const byUser = short({ approval: { by: 'user' } });
  assert.throws(() => retimeDecision([parent, byUser], byUser, { policy, now }), /方針の承認ではない/);
  assert.throws(() => retimeDecision([parent, expired], expired, { policy, now, finalValid: false }), /承認が中身と合わない/);
  assert.throws(() => retimeDecision([parent, expired], expired, { policy: { ...policy, shorts: {} }, now }), /無効/);
});
