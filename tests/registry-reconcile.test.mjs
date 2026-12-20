import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileYoutube } from '../scripts/lib/registry-reconcile.mjs';

const now = new Date('2026-10-09T12:00:00Z');
const opts = { now, graceDays: 1, evidenceRef: 'videos.list@2026-10-09T12:00:00.000Z' };
const pub = (id, status, extra = {}) => ({ id, status, platform: { id: `v-${id}`, privacy: 'private' }, ...extra });
const seen = (entries) => new Map(entries.map(([id, privacy, publishedAt = null]) => [`v-${id}`, { privacy, publishedAt }]));

test('予約の動画が public なら published へ進め、証拠と公開時刻を付ける', () => {
  const r = reconcileYoutube([pub('a', 'scheduled')], seen([['a', 'public', '2026-10-07T11:00:00Z']]), opts);
  assert.equal(r.checked, 1);
  assert.deepEqual(r.advance, [{ id: 'a', platform: { id: 'v-a', privacy: 'public', publishedAt: '2026-10-07T11:00:00.000Z', evidence: { kind: 'youtube-api', ref: opts.evidenceRef } } }]);
  assert.deepEqual(r.findings, []);
});

test('後戻り・消えたものは進めず fail の所見にする', () => {
  const r = reconcileYoutube([pub('a', 'published'), pub('b', 'scheduled')], seen([['a', 'private']]), opts);
  assert.deepEqual(r.advance, []);
  assert.deepEqual(r.findings.map((f) => [f.id, f.severity, f.code]), [['a', 'fail', 'not-public'], ['b', 'fail', 'gone']]);
});

test('期日を過ぎても非公開の予約は warn、予約前に public のものも warn（状態は人が決める）', () => {
  const r = reconcileYoutube([
    pub('a', 'scheduled', { publishAt: '2026-10-07T11:00:00Z' }),
    pub('b', 'scheduled', { publishAt: '2026-10-09T11:00:00Z' }),
    pub('c', 'uploaded_private'),
  ], seen([['a', 'private'], ['b', 'private'], ['c', 'public']]), opts);
  assert.deepEqual(r.advance, []);
  assert.deepEqual(r.findings.map((f) => [f.id, f.severity, f.code]), [['a', 'warn', 'overdue'], ['c', 'warn', 'public-before-scheduled']]);
});

test('外部 ID の無い行は数えない（検査 0 件を照合済みと呼ばない）', () => {
  const r = reconcileYoutube([{ id: 'a', status: 'draft' }], new Map(), opts);
  assert.equal(r.checked, 0);
});

test('止めた理由が unverified-legacy なら public を観測したとき published へ進め、退役・消失は照合しない', () => {
  const r = reconcileYoutube([
    pub('a', 'stopped', { stopReason: 'unverified-legacy' }),
    { id: 'b', status: 'stopped', stopReason: 'gone', platform: { id: 'v-b', privacy: 'gone' } },
    { id: 'c', status: 'stopped', stopReason: 'user-decision', platform: { id: 'v-c', privacy: 'gone' } },
    pub('d', 'stopped', { stopReason: 'unverified-legacy' }),
  ], seen([['a', 'public']]), opts);
  assert.equal(r.checked, 2);
  assert.deepEqual(r.advance.map((x) => x.id), ['a']);
  assert.deepEqual(r.gone, []);
  assert.deepEqual(r.findings, []);
});

test('止めた行で外部 ID があり privacy が gone でないものは実体を見て、取れなければ gone に合わせる（DN-1003）', () => {
  const r = reconcileYoutube([
    pub('a', 'stopped', { stopReason: 'user-decision' }),
    pub('b', 'stopped', { stopReason: 'superseded' }),
    pub('c', 'stopped', { stopReason: 'user-decision' }),
    { id: 'd', status: 'stopped', stopReason: 'gone', platform: { id: 'v-d', privacy: 'gone' } },
  ], seen([['b', 'private'], ['c', 'public']]), opts);
  assert.equal(r.checked, 3, 'gone 済みの行は数えない');
  assert.deepEqual(r.gone.map((g) => [g.id, g.platform.privacy]), [['a', 'gone']]);
  assert.deepEqual(r.advance, []);
  assert.deepEqual(r.findings.map((f) => [f.id, f.severity, f.code]), [['c', 'warn', 'stopped-but-public']]);
});
