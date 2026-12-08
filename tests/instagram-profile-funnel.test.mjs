import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { checkInstagramProfileFunnel, checkInstagramPinnedPlan } from '../scripts/lib/instagram-profile-funnel.mjs';

const account = { profile: {
  bio: '2級の次に1級土木を考える方へ。無料ガイドはリンクから',
  websiteUrl: 'https://doboku-note.com/links?utm_source=instagram&utm_medium=social&utm_campaign=bio-link&utm_content=bio',
} };
const utm = { source: 'instagram', medium: 'social', content: 'bio' };

test('Instagram bio は /links と4つの UTM パラメータを揃える', () => {
  assert.deepEqual(checkInstagramProfileFunnel(account, utm, 'https://doboku-note.com'), []);
  const wrong = structuredClone(account);
  wrong.profile.websiteUrl = 'http://doboku-note.com/links?utm_source=ig&utm_medium=social&utm_content=link_in_bio';
  const errors = checkInstagramProfileFunnel(wrong, utm, 'https://doboku-note.com');
  assert.ok(errors.some((x) => x.includes('HTTPS')));
  assert.ok(errors.some((x) => x.includes('utm_source')));
  assert.ok(errors.some((x) => x.includes('utm_campaign')));
  assert.ok(errors.some((x) => x.includes('utm_content')));
});

test('旧資格だけの bio と無料ガイド案内の欠落を拒む', () => {
  for (const bio of ['技術士一次・コンクリートの無料解説はリンクから', '1級土木の無料ガイド', '1級土木はリンクから']) {
    assert.ok(checkInstagramProfileFunnel({ profile: { ...account.profile, bio } }, utm, 'https://doboku-note.com').length > 0);
  }
});

const planned = { profile: { pinnedPosts: ['entry-w01', 'entry-w03', 'entry-w02'].map((key, i) => ({ order: i + 1, key, status: 'planned' })) } };
const legacy = { posts: ['start-guide', 'pe-first-stage-route', 'concrete-route'].map((key) => ({ key, caption: 'プロフィールのリンクから無料解説と教材へ' })) };

test('URL・素材未作成の新計画は旧3件と共存できる', () => {
  assert.deepEqual(checkInstagramPinnedPlan(planned, legacy), []);
});

test('新計画でも3本・順序・IDの一意性と旧原稿の導線は検査する', () => {
  const wrong = structuredClone(planned);
  wrong.profile.pinnedPosts[1].order = 1;
  wrong.profile.pinnedPosts[1].key = 'entry-w01';
  const errors = checkInstagramPinnedPlan(wrong, legacy);
  assert.ok(errors.some((x) => x.includes('順序')));
  assert.ok(errors.some((x) => x.includes('重複')));
  assert.ok(checkInstagramPinnedPlan({ profile: { pinnedPosts: [] } }, legacy).length > 0);
  assert.ok(checkInstagramPinnedPlan(planned, { posts: [] }).length > 0);
  assert.ok(checkInstagramPinnedPlan(planned, { posts: legacy.posts.map((p) => ({ ...p, caption: '旧原稿の導線欠落' })) }).some((x) => x.includes('導線')));
});

test('通常枠の予約・公開・固定は台帳の状態とURLを照合する', () => {
  for (const status of ['scheduled', 'published', 'pinned']) {
    const current = structuredClone(planned);
    const pin = current.profile.pinnedPosts[0];
    pin.status = status;
    if (status !== 'scheduled') pin.url = 'https://www.instagram.com/p/example/';
    const publication = { channel: 'instagram', format: 'carousel', legacyKey: 'civil-1/keyword-packs/entry-w01', status: status === 'pinned' ? 'published' : status, platform: { url: pin.url } };
    assert.deepEqual(checkInstagramPinnedPlan(current, legacy, [publication]), []);
    assert.ok(checkInstagramPinnedPlan(current, legacy).some((x) => x.includes('特定')));
    assert.ok(checkInstagramPinnedPlan(current, legacy, [publication, publication]).some((x) => x.includes('特定')));
    assert.ok(checkInstagramPinnedPlan(current, legacy, [{ ...publication, status: 'draft' }]).some((x) => x.includes('状態')));
    if (status !== 'scheduled') {
      assert.ok(checkInstagramPinnedPlan(current, legacy, [{ ...publication, platform: { url: 'https://www.instagram.com/p/wrong/' } }]).some((x) => x.includes('実表示URL')));
      delete pin.url;
      assert.ok(checkInstagramPinnedPlan(current, legacy, [publication]).some((x) => x.includes('実表示URL')));
    }
  }
});

test('固定済みの記録には実表示URLが必要', () => {
  const pinned = { profile: { pinnedPosts: [
    { order: 1, key: 'start-guide', status: 'pinned' },
    { order: 2, key: 'pe-first-stage-route', status: 'planned' },
    { order: 3, key: 'concrete-route', status: 'planned' },
  ] } };
  const posts = pinned.profile.pinnedPosts.map(({ key }) => ({ key, caption: 'プロフィールのリンクから無料解説と教材へ' }));
  assert.ok(checkInstagramPinnedPlan(pinned, { posts }).some((x) => x.includes('実表示URL')));
});
