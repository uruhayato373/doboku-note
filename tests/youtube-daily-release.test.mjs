import test from 'node:test';
import assert from 'node:assert/strict';
import { findRenderWorkspace, releaseQueue, shortRestoreArgs } from '../scripts/lib/youtube-daily-release.mjs';

const NOW = Date.parse('2026-11-12T12:30:00Z'); // JST 21:30
const lf = (work, extra = {}) => ({ id: `e/${work}/youtube.longform`, channel: 'youtube', format: 'longform', exam: 'e', work, status: 'qa_passed', media: { video: 'v' }, ...extra });
const short = (work, key, extra = {}) => ({ id: `e/${work}/youtube.short.${key}`, channel: 'youtube', format: 'short', exam: 'e', work, variant: key, status: 'draft', ...extra });
// 運営者が出すと決めた作品（release.packs）。下のテストは a・b・c を決めたものとして順番を見る
// 並びは、出してよい日（notBefore）、無ければ決めた日（decidedAt）の順。企画の一覧は日付を持たない
const release = [{ pack: 'e/a', decidedAt: '2026-11-01', notBefore: '2027-03-01' }, { pack: 'e/b', decidedAt: '2026-11-03', notBefore: null }, { pack: 'e/c', decidedAt: '2026-11-02', notBefore: '2027-02-01' }];
const plan = { entries: [] };
const releaseShorts = ['e/a', 'e/b', 'e/c'].map((pack) => ({ pack }));

test('通常動画はショートの在庫がある作品を先に、残りは出すと決めた日の順で 1 日の本数まで', () => {
  const q = releaseQueue({ release, releaseShorts, publications: [lf('a'), lf('b'), lf('c')], stocked: [{ pack: 'e/a', key: 'k1' }], plan, longformPerDay: 2, now: NOW });
  assert.deepEqual(q.longforms.map((l) => l.pack), ['e/a', 'e/b']);
  assert.equal(q.remaining.longforms, 3);
  assert.equal(releaseQueue({ release, releaseShorts, publications: [lf('a'), lf('b'), lf('c')], stocked: [], plan, longformPerDay: Infinity, now: NOW }).longforms.length, 3, '投稿の本数に 1 日の上限は無い（DN-1433）');
});

test('ショートは親が予約・公開に進んでから、親の公開の 10 時間後以降。投稿の本数に 1 日の上限は無い', () => {
  const parent = lf('a', { status: 'scheduled', publishAt: '2026-11-13T03:15:00Z', platform: { id: 'AAAAAAAAAAA' } });
  const q = releaseQueue({ release, releaseShorts, publications: [parent, lf('b')], stocked: [{ pack: 'e/a', key: 'k1' }, { pack: 'e/a', key: 'k2' }, { pack: 'e/b', key: 'k1' }], plan, longformPerDay: 2, now: NOW });
  assert.deepEqual(q.longforms.map((l) => l.pack), ['e/b']);
  assert.deepEqual(q.shorts.map((s) => s.pub), ['e/a/youtube.short.k1', 'e/a/youtube.short.k2']);
  assert.equal(q.shorts[0].notBefore, '2026-11-13T13:15:00.000Z');
});

test('投稿済みのショートは、親が公開されたら関連動画の設定へ、記録済みなら予約へ', () => {
  const parent = lf('a', { status: 'published', publishAt: '2026-11-11T11:30:00Z', platform: { id: 'AAAAAAAAAAA' } });
  const s1 = short('a', 'k1', { status: 'uploaded_private', relatedTo: parent.id, publishAt: '2026-11-13T22:30:00Z', platform: { id: 'BBBBBBBBBBB' } });
  const s2 = short('a', 'k2', { status: 'uploaded_private', relatedTo: parent.id, publishAt: '2026-11-14T08:30:00Z', platform: { id: 'CCCCCCCCCCC', relatedVideoId: 'AAAAAAAAAAA' } });
  const s3 = short('a', 'k3', { status: 'uploaded_private', relatedTo: parent.id, publishAt: '2026-11-12T08:30:00Z', platform: { id: 'DDDDDDDDDDD' } });
  const q = releaseQueue({ release, releaseShorts, publications: [parent, s1, s2, s3], stocked: [], plan, longformPerDay: 2, now: NOW });
  assert.deepEqual(q.needRelated.map((x) => x.pub), [s1.id, s3.id]);
  assert.deepEqual(q.toSchedule, [s2.id]);
  assert.deepEqual(q.expired, [s3.id]);
});

test('日時だけ付いて承認の前で止まった通常動画は続きから進める。過ぎた日時は wire が付け直すので、出すと決めた作品は落とさない', () => {
  const q = releaseQueue({ release, releaseShorts, publications: [lf('a', { publishAt: '2026-11-14T03:15:00Z' }), lf('b', { publishAt: '2026-11-11T03:15:00Z' })], stocked: [], plan, longformPerDay: 4, now: NOW });
  assert.deepEqual(q.longforms.map((l) => l.pack), ['e/b', 'e/a']);
});

test('準備まで済んだショートは先頭に並べる（日時を過ぎないように）', () => {
  const parent = lf('a', { status: 'scheduled', publishAt: '2026-11-13T03:15:00Z', platform: { id: 'AAAAAAAAAAA' } });
  const prepared = short('a', 'k1', { status: 'rendered', publishAt: '2026-11-13T22:30:00Z' });
  const q = releaseQueue({ release, releaseShorts, publications: [parent, prepared, lf('b'), lf('c')], stocked: [{ pack: 'e/a', key: 'k1' }, { pack: 'e/a', key: 'k2' }], plan, longformPerDay: Infinity, now: NOW });
  assert.deepEqual(q.shorts.map((s) => s.pub), ['e/a/youtube.short.k1', 'e/a/youtube.short.k2']);
  assert.deepEqual(q.longforms.map((l) => l.pack), ['e/b', 'e/c']);
});

test('前倒しの間は、承認済みで未投稿の通常動画を付け直しの対象にする', () => {
  const pubs = [lf('a', { status: 'approved', publishAt: '2027-01-01T11:30:00Z' }), lf('b', { status: 'approved', publishAt: '2026-12-01T11:30:00Z', delivery: { uploadRequestedAt: 'x' } })];
  const fl = { ...plan, cycle: { frontLoad: { from: '2026-11-13', to: '2027-01-31' } } };
  assert.deepEqual(releaseQueue({ release, releaseShorts, publications: pubs, stocked: [], plan: fl, longformPerDay: 2, now: NOW, today: '2026-11-12' }).toReplace, ['e/a']);
  assert.deepEqual(releaseQueue({ release, releaseShorts, publications: pubs, stocked: [], plan: fl, longformPerDay: 2, now: NOW, today: '2027-02-01' }).toReplace, []);
});

test('出すと決めていない完成品は、日時が付いていても出さず数だけ出す（2026-12-27）', () => {
  const pubs = [lf('a'), lf('b', { publishAt: '2026-11-14T03:15:00Z' }), lf('c')];
  const none = releaseQueue({ publications: pubs, stocked: [{ pack: 'e/a', key: 'k1' }], plan, longformPerDay: Infinity, now: NOW });
  assert.deepEqual([none.longforms, none.shorts, none.remaining.notReleased], [[], [], 3]);
  const one = releaseQueue({ release: [{ pack: 'e/c' }], publications: pubs, stocked: [], plan, longformPerDay: Infinity, now: NOW });
  assert.deepEqual([one.longforms.map((l) => l.pack), one.remaining.notReleased], [['e/c'], 2]);
});

test('ショートも出すと決めた作品だけ。ほかの在庫は数だけ出し、承認まで済んだ行は続きから進める（2026-12-27）', () => {
  const parent = lf('a', { status: 'published', publishAt: '2026-11-10T03:15:00Z', platform: { id: 'AAAAAAAAAAA' } });
  const stocked = [{ pack: 'e/a', key: 'k1' }, { pack: 'e/a', key: 'k2' }];
  const none = releaseQueue({ release, publications: [parent], stocked, plan, longformPerDay: 2, now: NOW });
  assert.deepEqual([none.shorts, none.remaining.shorts, none.remaining.shortsNotReleased], [[], 0, 2]);
  const approved = short('a', 'k2', { status: 'approved', publishAt: '2026-11-14T08:30:00Z' });
  const going = releaseQueue({ release, publications: [parent, approved], stocked, plan, longformPerDay: 2, now: NOW });
  assert.deepEqual([going.shorts.map((x) => x.pub), going.remaining.shortsNotReleased], [['e/a/youtube.short.k2'], 1]);
  const decided = releaseQueue({ release, releaseShorts: [{ pack: 'e/a' }], publications: [parent], stocked, plan, longformPerDay: 2, now: NOW });
  assert.deepEqual([decided.shorts.length, decided.remaining.shortsNotReleased], [2, 0]);
});

test('保留の作品は通常動画もショートも出さない', () => {
  const parent = lf('a', { status: 'scheduled', publishAt: '2026-11-13T03:15:00Z', platform: { id: 'AAAAAAAAAAA' } });
  const q = releaseQueue({ release, releaseShorts, publications: [parent, lf('b'), lf('c')], stocked: [{ pack: 'e/a', key: 'k1' }], plan, longformPerDay: 4, now: NOW, hold: [{ pack: 'e/a' }, { pack: 'e/b' }] });
  assert.deepEqual(q.longforms.map((l) => l.pack), ['e/c']);
  assert.deepEqual(q.shorts, []);
});


test('予約の前に素材を戻すため、ショートの公開 ID から restore の pack と key を出す', () => {
  assert.deepEqual(shortRestoreArgs('pe-construction/toan-kousei-template/youtube.short.point-koukarisk-2'), { pack: 'pe-construction/toan-kousei-template', key: 'point-koukarisk-2' });
  assert.throws(() => shortRestoreArgs('pe-construction/toan-kousei-template/youtube.longform'), /ショート/);
  assert.throws(() => shortRestoreArgs('not-an-id'), /ショート/);
});

test('描画の作業場は、メインの作業ツリーを先に、無ければほかの worktree から探す（DN-1533）', () => {
  const has = (...files) => (path) => files.includes(path);
  const main = '/repo/.tmp/video-render/v1', other = '/repo/wt/.tmp/video-render/v1';
  const roots = ['/repo', '/repo/wt'];
  assert.equal(findRenderWorkspace(roots, 'v1', has(`${main}/render-manifest.json`, `${other}/render-manifest.json`)), main);
  assert.equal(findRenderWorkspace(roots, 'v1', has(`${other}/render-manifest.json`)), other);
  assert.equal(findRenderWorkspace(roots, 'v1', has(other)), null, '描画の記録が無いフォルダは使わない');
});
