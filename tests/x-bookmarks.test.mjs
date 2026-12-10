import test from 'node:test';
import assert from 'node:assert/strict';
import { authorHash, externalLinks, isoWeek, mergeCollected, normalizeImageUrls, statusIdFromHref, takeUntilKnown } from '../scripts/lib/x-bookmarks.mjs';
import { hashUser } from '../scripts/lib/x-reply-candidates.mjs';
import { XBookmarks } from '../scripts/lib/dataset-schemas.mjs';

test('status のパスから相手と ID を取り、写真や分析のページは取らない', () => {
  assert.deepEqual(statusIdFromHref('/someone/status/123'), { author: 'someone', id: '123' });
  assert.equal(statusIdFromHref('/someone/status/123/photo/1'), null);
  assert.equal(statusIdFromHref('/someone'), null);
});

test('差分の取得は台帳にある ID に届いた所で止まる（毎週同じ分を取り直さない）', () => {
  const r = takeUntilKnown([{ id: '5' }, { id: '4' }, { id: '4' }, { id: '3' }, { id: '2' }], new Set(['3']));
  assert.deepEqual(r.fresh.map((x) => x.id), ['5', '4']);
  assert.equal(r.reachedKnown, true);
});

test('全件を遡るときは止まらず、台帳に無い分だけを返す（初回）', () => {
  const r = takeUntilKnown([{ id: '5' }, { id: '3' }, { id: '1' }], new Set(['3']), { all: true });
  assert.deepEqual(r.fresh.map((x) => x.id), ['5', '1']);
  assert.equal(r.reachedKnown, false);
});

test('画像は原寸の URL にそろえ、大きさ違いの重複とアイコンを除く', () => {
  const r = normalizeImageUrls([
    'https://pbs.twimg.com/media/ABC?format=jpg&name=small',
    'https://pbs.twimg.com/media/ABC?format=jpg&name=900x900',
    'https://pbs.twimg.com/profile_images/1/a.jpg',
  ]);
  assert.deepEqual(r, ['https://pbs.twimg.com/media/ABC?format=jpg&name=orig']);
});

test('外部リンクは X 自身のページを外し、t.co の短縮リンクは残す', () => {
  assert.deepEqual(externalLinks(['/hashtag/土木', 'https://x.com/a/status/1', 'https://t.co/xyz', 'https://t.co/xyz', 'mailto:a@b']), ['https://t.co/xyz']);
});

test('取り込んだ週は ISO 週', () => {
  assert.equal(isoWeek(new Date('2026-12-10T00:00:00Z')), '2026-W50');
  assert.equal(isoWeek(new Date('2027-01-01T00:00:00Z')), '2026-W53');
});

test('相手のハッシュは返信の台帳と同じ作り（同じ相手を結べる）', () => {
  assert.equal(authorHash('SomeOne'), hashUser('someone'));
});

test('追記は判定済みの行を上書きせず、新しい分を未判定で先頭に足し、相手のハンドルを台帳に残さない', () => {
  const ledger = { schemaVersion: 1, bookmarks: [{ id: '1', verdict: 'reference', summary: '判定済みの行' }] };
  const out = mergeCollected(ledger, [
    { id: '2', author: 'a', postedAt: '2026-12-01T00:00:00.000Z', driveFolder: 'Xブックマーク/2026-12-10/2' },
    { id: '1', author: 'b', driveFolder: 'x' },
  ], '2026-W50');
  assert.deepEqual(out.bookmarks.map((b) => [b.id, b.verdict]), [['2', 'untriaged'], ['1', 'reference']]);
  assert.equal(out.bookmarks[1].summary, '判定済みの行');
  assert.ok(!JSON.stringify(out.bookmarks[0]).includes('"a"'));
  assert.ok(XBookmarks.safeParse({ ...out, bookmarks: [out.bookmarks[0]] }).success);
});

test('型: 判定した行は要約・種類・理由・判定日が要り、採用は渡し先が要る', () => {
  const base = { id: '9', authorHash: 'abcdef012345', postedAt: null, collectedWeek: '2026-W50', driveFolder: 'Xブックマーク/2026-12-10/9' };
  const ok = (row) => XBookmarks.safeParse({ schemaVersion: 1, bookmarks: [row] }).success;
  assert.equal(ok({ ...base, verdict: 'untriaged' }), true);
  assert.equal(ok({ ...base, verdict: 'reference' }), false);
  const triaged = { ...base, summary: '過去問の解説を図で見せる型の例', kind: 'sns-format', reason: '投稿の型の参考', triagedAt: '2026-12-12' };
  assert.equal(ok({ ...triaged, verdict: 'reference' }), true);
  assert.equal(ok({ ...triaged, verdict: 'adopt' }), false);
  assert.equal(ok({ ...triaged, verdict: 'adopt', destination: { ledger: 'backlog', id: 'DN-1500' } }), true);
  assert.equal(ok({ ...triaged, verdict: 'adopt', destination: { ledger: 'backlog', id: 'X-1' } }), false);
});
