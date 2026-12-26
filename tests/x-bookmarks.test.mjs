import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { authorHash, externalLinks, extractPosts, isoWeek, mergeCollected, normalizeImageUrls, postedAtFromId, statusIdFromHref, takeUntilKnown } from '../scripts/lib/x-bookmarks.mjs';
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

test('投稿日時は投稿 ID から取る（画面の time から取っていた台帳の値と一致）', () => {
  assert.equal(postedAtFromId('2132792799288529073'), '2026-12-15T11:00:03.000Z');
});

// 2026-12-26 の画面の形（data-testid と time が無く、引用は article の入れ子）を写した見本
const NAME = '<a href="/me"><img></a><a href="/me"><div dir="auto">名前</div></a>';
const FOOT = '<div role="group"><button><span dir="ltr">1</span></button></div>';
const SCREEN = `
<article>${NAME}<a href="/me/status/3">12月23日</a>
  <div lang="ja" dir="auto">書き出し<a href="https://t.co/a">t.co/a</a><button>さらに表示</button></div>
  <a href="https://t.co/card"><img src="https://pbs.twimg.com/card_img/1"></a>${FOOT}</article>
<article>${NAME}<a href="/me/status/2">12月22日</a><div dir="auto">引用した本文</div>
  <div role="link"><a href="/you/status/9"></a><article><div dir="auto">相手</div><div dir="auto">引用先の本文</div><img src="https://pbs.twimg.com/media/q"></article></div>${FOOT}</article>
<article>${NAME}<a href="/me/status/1">12月4日</a><a href="/me/status/1"><div dir="auto">記事の題名</div><div dir="auto">記事の書き出し</div></a>${FOOT}</article>`;

async function extract(known, onMore) {
  const { document } = parseHTML(`<body>${SCREEN}</body>`);
  for (const b of document.querySelectorAll('button')) if (b.textContent === 'さらに表示') b.addEventListener('click', () => onMore(b));
  globalThis.document = document;
  try { return await extractPosts(known); } finally { delete globalThis.document; }
}

test('新しい画面の投稿を読む: 全文を開き、引用先の URL と記事の題名を取る', async () => {
  const [a, b, c, ...rest] = await extract([], (button) => { button.parentElement.append('続き'); button.remove(); });
  assert.equal(rest.length, 0, '引用の中の article は投稿に数えない');
  assert.deepEqual([a.href, a.text, a.truncated, a.quoteHref], ['/me/status/3', '書き出しt.co/a続き', false, null]);
  assert.deepEqual([a.linkHrefs, a.cardHrefs], [['https://t.co/a'], ['https://t.co/card']]);
  assert.deepEqual([b.href, b.text, b.quoteHref, b.images.length], ['/me/status/2', '引用した本文', '/you/status/9', 1]);
  assert.deepEqual([c.href, c.text], ['/me/status/1', '記事の題名\n記事の書き出し']);
});

test('台帳にある投稿は「さらに表示」を開かず、開けなかった投稿は途中までと分かる', async () => {
  let clicks = 0;
  assert.equal((await extract(['3'], () => { clicks++; }))[0].truncated, true);
  assert.equal(clicks, 0);
  assert.equal((await extract([], () => { clicks++; }))[0].truncated, true);
  assert.equal(clicks, 1);
});
