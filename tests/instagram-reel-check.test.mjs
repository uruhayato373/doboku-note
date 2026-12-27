import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { checkInstagramReels, checkMuseQueue } from '../scripts/lib/instagram-reel-check.mjs';

const CAPTION = '本文。\nプロフィールのリンク→資格の入口';
function fixture(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'dn-reel-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
}
const reel = (over = {}) => ({ id: 'x/a/instagram.reel', channel: 'instagram', format: 'reel', status: 'draft', copy: 'a/reels/caption.txt', ...over });

test('対象は台帳のリールだけ。0 件は PASS にしない', (t) => {
  const root = fixture(t, { 'a/reels/caption.txt': CAPTION });
  assert.deepEqual(checkInstagramReels(root, [reel(), reel({ id: 'c', format: 'carousel', copy: 'none' }), reel({ id: 's', status: 'stopped', copy: 'none' })]), { errors: [], reels: 1, mediaInspected: 0 });
  assert.match(checkInstagramReels(root, []).errors[0], /検査不成立/);
});

test('URL・案内の欠落・同文・重複 ID・公開 URL の無い公開済みを止める', (t) => {
  const root = fixture(t, { 'a/reels/caption.txt': CAPTION, 'b/reels/caption.txt': 'https://example.com を見る' });
  const errors = checkInstagramReels(root, [reel({ status: 'published' }), reel(), reel({ id: 'y', status: 'scheduled' }), reel({ id: 'z', copy: 'b/reels/caption.txt' })]).errors.join('\n');
  for (const want of [/公開 URL が無い/, /公開 ID が重複/, /同じキャプション/, /予約日時が無い/, /URL がある/, /案内が無い/]) assert.match(errors, want);
});

test('--media は動画の欠落・解像度・尺を見る', (t) => {
  const root = fixture(t, { 'a/reels/caption.txt': CAPTION });
  assert.match(checkInstagramReels(root, [reel()], { media: true }).errors[0], /手元に無い/);
  writeFileSync(join(root, 'a/reels/video.mp4'), 'v');
  const ok = checkInstagramReels(root, [reel()], { media: true, probe: () => ({ width: 1080, height: 1920, duration: 28 }) });
  assert.deepEqual([ok.errors, ok.mediaInspected], [[], 1]);
  assert.equal(checkInstagramReels(root, [reel()], { media: true, probe: () => ({ width: 1080, height: 1350, duration: 3 }) }).errors.length, 2);
});

test('公開済み・予約済みの作品の再投稿待ち、二重の待ち、証拠の無い投稿済みを止める', () => {
  const rows = [reel(), reel({ id: 'p', status: 'published' }), reel({ id: 'q', status: 'scheduled' })];
  const q = (folder, post) => ({ folder, post: { status: 'queued', plannedAt: '2027-01-19T20:30:00+09:00', posted: null, ...post } });
  assert.deepEqual(checkMuseQueue([q('1', { registryId: 'x/a/instagram.reel' }), q('2', { registryId: null }), q('3', { status: 'posted', posted: { at: 'a', permalink: 'u' } })], rows), []);
  const errors = checkMuseQueue([q('1', { registryId: 'p' }), q('2', { registryId: 'q' }), q('3', { registryId: 'x/a/instagram.reel' }), q('4', { registryId: 'x/a/instagram.reel' }), q('5', { status: 'posted' }), q('6', { registryId: 'none' })], rows);
  assert.equal(errors.length, 5);
});

test('保管（stock）は日時を持たず、素材がそろったものだけ。日時を付けるのは投稿待ち（queued）にするとき', () => {
  const rows = [reel(), reel({ id: 'p', status: 'published' })];
  const files = [{ name: '00-cover.jpg' }];
  const s = (folder, post) => ({ folder, post: { status: 'stock', plannedAt: null, media: { files }, posted: null, registryId: null, ...post } });
  assert.deepEqual(checkMuseQueue([s('a', { registryId: 'x/a/instagram.reel' }), s('b', {})], rows), []);
  assert.match(checkMuseQueue([s('a', { plannedAt: '2027-01-19T20:30:00+09:00' })], rows)[0], /stock なのに plannedAt/);
  assert.match(checkMuseQueue([s('a', { media: { files: [] } })], rows)[0], /素材が無い/);
  assert.match(checkMuseQueue([s('a', { registryId: 'p' })], rows)[0], /保管にしている/);
  assert.match(checkMuseQueue([s('a', { status: 'queued' })], rows)[0], /queued なのに plannedAt が無い/);
  assert.match(checkMuseQueue([s('a', { registryId: 'x/a/instagram.reel' }), s('b', { status: 'queued', plannedAt: '2027-01-19T20:30:00+09:00', registryId: 'x/a/instagram.reel' })], rows)[0], /同じ公開 ID/);
  assert.match(checkMuseQueue([s('a', { status: 'draft' })], rows)[0], /stock・queued・posted でない/);
});
