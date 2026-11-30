// Kindle の配布物・ページ画像は非公開 R2 が正本で、手元はキャッシュ（2026-11-30）。
// 手元にしか無い版を消さない・R2 の古い版を KDP へ渡さない・壊れた版を置かない、を固定する。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { canPruneDistFile, classifyDistFile, selectKindleWork } from '../scripts/lib/kindle-dist-cache.mjs'
import { clearObjectMemo, fetchToFile, getVerifiedObject, getVerifiedObjectCached } from '../scripts/lib/r2-object.mjs'
import { stageDistFile } from '../scripts/lib/kindle-stage.mjs'
import { readPreviewPage } from '../scripts/lib/kindle-preview-store.mjs'
import { groupFor, loadConfig } from '../scripts/lib/asset-storage.mjs'

const sha = (b) => createHash('sha256').update(b).digest('hex')
const DAY = 86_400_000
const config = { buckets: { private: { name: 'test-private' } } }
const entryOf = (buf, extra = {}) => ({ bucket: 'private', r2Key: 'k/x', sha256: sha(buf), bytes: buf.length, ...extra })
/** getBody の差し替え: key → Buffer。呼ばれた key を記録する */
const fakeR2 = (objects) => {
  const calls = []
  const getBody = async (bucket, key) => { calls.push(`${bucket}:${key}`); if (!objects[key]) throw new Error('NoSuchKey'); return Readable.from([objects[key]]) }
  return { getBody, calls }
}

test('classifyDistFile: 一致・向き（更新時刻と verifiedAt）・決まらない・R2 に無い', () => {
  const verifiedAt = '2026-11-29T22:42:47.000Z'
  const v = Date.parse(verifiedAt)
  const entry = { sha256: 'a', verifiedAt }
  assert.equal(classifyDistFile({ localSha: 'a', localMtimeMs: v - DAY, entry }), 'same')
  assert.equal(classifyDistFile({ localSha: 'b', localMtimeMs: v - DAY, entry }), 'r2-newer')
  assert.equal(classifyDistFile({ localSha: 'b', localMtimeMs: v + DAY, entry }), 'local-newer')
  assert.equal(classifyDistFile({ localSha: 'b', localMtimeMs: v + 30_000, entry }), 'unknown')
  assert.equal(classifyDistFile({ localSha: 'b', localMtimeMs: v, entry: { sha256: 'a' } }), 'unknown')
  assert.equal(classifyDistFile({ localSha: 'b', localMtimeMs: v, entry: undefined }), 'not-offloaded')
})

test('canPruneDistFile: R2 と同じか R2 が新しく、日数を過ぎたものだけ消す', () => {
  const now = Date.parse('2026-12-10T00:00:00Z')
  const old = now - 4 * DAY
  assert.equal(canPruneDistFile({ kind: 'same', localMtimeMs: old, nowMs: now, minAgeDays: 3 }), true)
  assert.equal(canPruneDistFile({ kind: 'r2-newer', localMtimeMs: old, nowMs: now, minAgeDays: 3 }), true)
  assert.equal(canPruneDistFile({ kind: 'same', localMtimeMs: now - DAY, nowMs: now, minAgeDays: 3 }), false)
  for (const kind of ['local-newer', 'unknown', 'not-offloaded']) {
    assert.equal(canPruneDistFile({ kind, localMtimeMs: old, nowMs: now, minAgeDays: 3 }), false, kind)
  }
})

test('selectKindleWork: kindle-*・kdp-*・Downloads の写しを日数で選び、kindle-preview は残す', () => {
  const now = Date.parse('2026-12-10T00:00:00Z')
  const old = now - 8 * DAY
  const e = (where, name, m = old) => ({ where, name, path: `/x/${name}`, newestMtimeMs: m })
  const picked = selectKindleWork([
    e('tmp', 'kindle-c-02-r07'), e('tmp', 'kindle-pop'), e('tmp', 'kdp-c-02-draft.log'), e('tmp', 'kindle-preview'),
    e('tmp', 'media'), e('tmp', 'kindle-c-03-r07', now - DAY),
    e('downloads', 'kindle-c-02-r07.epub'), e('downloads', 'kindle-cover-c-02-r07.jpg'), e('downloads', 'kindle-notes.txt'),
  ], { nowMs: now, maxAgeDays: 7 }).map((x) => x.name)
  assert.deepEqual(picked, ['kindle-c-02-r07', 'kindle-pop', 'kdp-c-02-draft.log', 'kindle-c-02-r07.epub', 'kindle-cover-c-02-r07.jpg'])
})

test('getVerifiedObject: sha256・bytes が manifest と違えば投げる', async () => {
  const buf = Buffer.from('cover-bytes')
  const { getBody } = fakeR2({ 'k/x': buf })
  const ok = await getVerifiedObject('scripts/kindle-dist/x.jpg', { entry: entryOf(buf), config, getBody })
  assert.equal(ok.buffer.toString(), 'cover-bytes')
  await assert.rejects(getVerifiedObject('scripts/kindle-dist/x.jpg', { entry: entryOf(buf, { sha256: 'f'.repeat(64) }), config, getBody }), /sha256/)
  await assert.rejects(getVerifiedObject('scripts/kindle-dist/x.jpg', { entry: entryOf(buf, { bytes: 1 }), config, getBody }), /bytes/)
  await assert.rejects(getVerifiedObject('scripts/kindle-dist/none.jpg', { entries: {}, config, getBody }), /manifest に無い/)
})

test('getVerifiedObjectCached: 同じ版は R2 を読み直さず、版が変われば読み直す', async () => {
  clearObjectMemo()
  const a = Buffer.from('v1'); const b = Buffer.from('v2')
  const r2 = fakeR2({ 'k/x': a })
  await getVerifiedObjectCached('p.jpg', { entry: entryOf(a), config, getBody: r2.getBody })
  await getVerifiedObjectCached('p.jpg', { entry: entryOf(a), config, getBody: r2.getBody })
  assert.equal(r2.calls.length, 1)
  const r2b = fakeR2({ 'k/x': b })
  const got = await getVerifiedObjectCached('p.jpg', { entry: entryOf(b), config, getBody: r2b.getBody })
  assert.equal(got.buffer.toString(), 'v2')
  assert.equal(r2b.calls.length, 1)
  clearObjectMemo()
})

test('fetchToFile: 壊れた版は dest に置かず一時ファイルも残さない', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'r2obj-'))
  try {
    const buf = Buffer.from('epub-bytes')
    const dest = join(dir, 'a.epub')
    await fetchToFile('scripts/kindle-dist/a.epub', dest, { entry: entryOf(buf), config, getBody: fakeR2({ 'k/x': buf }).getBody })
    assert.equal(readFileSync(dest, 'utf8'), 'epub-bytes')
    const bad = join(dir, 'b.epub')
    await assert.rejects(fetchToFile('scripts/kindle-dist/b.epub', bad, { entry: entryOf(buf, { sha256: '0'.repeat(64) }), config, getBody: fakeR2({ 'k/x': buf }).getBody }))
    assert.equal(existsSync(bad), false)
    assert.equal(existsSync(`${bad}.${process.pid}.r2-tmp`), false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('stageDistFile: 手元が R2 と同じなら写す・古ければ R2 から取る・新しければ止める', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stage-'))
  try {
    const r2Buf = Buffer.from('r2-version')
    const verifiedAt = '2026-11-29T22:42:47.000Z'
    const entry = entryOf(r2Buf, { verifiedAt })
    const r2 = fakeR2({ 'k/x': r2Buf })
    const deps = { distDir: dir, entry, config, getBody: r2.getBody }
    const local = join(dir, 'c.epub')
    const dest = join(dir, 'out.epub')

    writeFileSync(local, r2Buf)
    assert.equal((await stageDistFile('c.epub', dest, deps)).from, 'local')
    assert.equal(r2.calls.length, 0)

    writeFileSync(local, 'old-local')
    utimesSync(local, new Date('2026-11-28T00:00:00Z'), new Date('2026-11-28T00:00:00Z'))
    assert.equal((await stageDistFile('c.epub', dest, deps)).from, 'r2')
    assert.equal(readFileSync(dest, 'utf8'), 'r2-version')

    writeFileSync(local, 'new-local')
    utimesSync(local, new Date('2026-11-30T12:00:00Z'), new Date('2026-11-30T12:00:00Z'))
    await assert.rejects(stageDistFile('c.epub', dest, deps), /R2 に上がっていない/)

    rmSync(local)
    assert.equal((await stageDistFile('c.epub', dest, deps)).from, 'r2')
    await assert.rejects(stageDistFile('none.epub', dest, { ...deps, entry: null }), /手元にも R2/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('readPreviewPage: 目録（台帳で確かめる）の sha256 でページを確かめ、目録に無いページは null', async () => {
  clearObjectMemo()
  const png = Buffer.from('png-1')
  const manifestBuf = Buffer.from(JSON.stringify({ pages: [{ file: 'p-001.png', sha256: sha(png), bytes: png.length }] }))
  const rel = '.tmp/kindle-preview/c-06-r07/manifest.json'
  const entries = { [rel]: { bucket: 'private', r2Key: 'kindle/preview/c-06-r07/manifest.json', sha256: sha(manifestBuf), bytes: manifestBuf.length } }
  const { getBody } = fakeR2({ 'kindle/preview/c-06-r07/manifest.json': manifestBuf, 'kindle/preview/c-06-r07/p-001.png': png })
  const got = await readPreviewPage('c-06-r07', 'p-001.png', { entries, config, getBody })
  assert.equal(got.toString(), 'png-1')
  assert.equal(await readPreviewPage('c-06-r07', 'p-999.png', { entries, config, getBody }), null)
  assert.equal(await readPreviewPage('x-00', 'p-001.png', { entries, config, getBody }), null)
  clearObjectMemo()
})

test('kindle-preview group: 台帳に載せるのは冊ごとの目録だけ（ページの PNG は載せない）', () => {
  const cfg = loadConfig()
  assert.equal(groupFor('.tmp/kindle-preview/c-06-r07/manifest.json', cfg)?.id, 'kindle-preview')
  assert.equal(groupFor('.tmp/kindle-preview/c-06-r07/p-001.png', cfg), null)
})
