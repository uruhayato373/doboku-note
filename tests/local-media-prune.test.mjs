// 動画の素材・描画の作業場は Drive が正本で、手元は公開が済んだ作品からクラウドで確かめて消す（2026-11-30）。
// 手元にしか無いもの・制作中の作品・クラウドで確かめられないものを消さない、を固定する。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { finishedWorks, selectAudioChunkDirs, selectVerifiedPrune, workOfRel } from '../scripts/lib/local-media-prune.mjs'

const DAY = 86_400_000
const now = Date.parse('2026-12-20T00:00:00Z')
const old = now - 20 * DAY

test('finishedWorks: 公開がすべて published・scheduled・stopped の作品だけ', () => {
  const fin = finishedWorks([
    { work: 'a', status: 'published' }, { work: 'a', status: 'scheduled' },
    { work: 'b', status: 'published' }, { work: 'b', status: 'draft' },
    { work: 'c', status: 'stopped' },
    { work: 'd', status: 'qa_passed' },
    { status: 'published' },
  ])
  assert.deepEqual([...fin].sort(), ['a', 'c'])
})

test('workOfRel: 素材と作業場から作品名・共有素材（_brand）は null', () => {
  assert.equal(workOfRel('.tmp/media/civil-construction-1/c1-x/youtube.longform/video.0123abcd.mp4'), 'c1-x')
  assert.equal(workOfRel('.tmp/video-render/c1-x/img/01.png'), 'c1-x')
  assert.equal(workOfRel('.tmp/media/_brand/bridge/background.0123abcd.png'), null)
  assert.equal(workOfRel('.tmp/other/x.png'), null)
})

test('selectVerifiedPrune: 台帳・大きさ・クラウドの sha256・公開済み・日数を全部満たすものだけ消す', () => {
  const rel = (w, f) => `.tmp/media/ex/${w}/youtube.longform/${f}`
  const driveEntries = {
    [rel('done', 'a.11111111.png')]: { bytes: 10, sha256: 's1' },
    [rel('done', 'b.22222222.png')]: { bytes: 10, sha256: 's2' },
    [rel('done', 'c.33333333.png')]: { bytes: 10, sha256: 's3' },
    [rel('wip', 'd.44444444.png')]: { bytes: 10, sha256: 's4' },
    [rel('done', 'e.55555555.png')]: { bytes: 10, sha256: 's5' },
  }
  const cloud = { [rel('done', 'a.11111111.png')]: 's1', [rel('done', 'b.22222222.png')]: 's2', [rel('wip', 'd.44444444.png')]: 's4', [rel('done', 'e.55555555.png')]: 's5' }
  const locals = [
    { rel: rel('done', 'a.11111111.png'), bytes: 10, mtimeMs: old }, // 消す
    { rel: rel('done', 'b.22222222.png'), bytes: 9, mtimeMs: old }, // 手元が違う
    { rel: rel('done', 'c.33333333.png'), bytes: 10, mtimeMs: old }, // クラウドに無い
    { rel: rel('wip', 'd.44444444.png'), bytes: 10, mtimeMs: old }, // 制作中
    { rel: rel('done', 'e.55555555.png'), bytes: 10, mtimeMs: now - DAY }, // 最近触った
    { rel: rel('done', 'audio.wav'), bytes: 10, mtimeMs: old }, // 台帳に無い
  ]
  const { prune, keep } = selectVerifiedPrune(locals, { driveEntries, cloudSha: (r) => cloud[r] ?? null, finished: new Set(['done']), nowMs: now, minAgeDays: 14 })
  assert.deepEqual(prune, [rel('done', 'a.11111111.png')])
  assert.deepEqual(keep, { '手元が台帳と違う': 1, 'クラウドで確かめられない': 1, '公開が済んでいない作品': 1, '最近触った': 1, 'Drive の台帳に無い': 1 })
})

test('selectVerifiedPrune: 検査 0 件は 0 件を返す（消すものが無い）', () => {
  assert.deepEqual(selectVerifiedPrune([], { driveEntries: {}, cloudSha: () => null, finished: new Set(), nowMs: now, minAgeDays: 14 }), { prune: [], keep: {} })
})

test('selectAudioChunkDirs: audio-chunks だけを日数で選ぶ', () => {
  const picked = selectAudioChunkDirs([
    { rel: '.tmp/media/ex/w/work/factory/audio-chunks', newestMtimeMs: old },
    { rel: '.tmp/media/ex/w2/work/factory/audio-chunks', newestMtimeMs: now - DAY },
    { rel: '.tmp/media/ex/w/work/factory', newestMtimeMs: old },
  ], { nowMs: now, minAgeDays: 3 }).map((d) => d.rel)
  assert.deepEqual(picked, ['.tmp/media/ex/w/work/factory/audio-chunks'])
})
