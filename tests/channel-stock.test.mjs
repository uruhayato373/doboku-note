import test from 'node:test';
import assert from 'node:assert/strict';
import { channelStock, loadChannelStock, renderStockSection, STOCK_CHANNELS, STOCK_SECTION, stockSectionGaps } from '../scripts/lib/channel-stock.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const lf = (work, extra = {}) => ({ id: `e/${work}/youtube.longform`, exam: 'e', work, title: work, status: 'qa_passed', stocked: true, ...extra });
const input = (over = {}) => ({ longforms: [], policy: { release: { packs: [], shorts: [] } }, shorts: [], publications: [], xPosts: [], xPlanned: new Set(), musePosts: [], ...over });
const pick = (channels, id) => { const c = channels.find((x) => x.id === id); return [c.stock.map((s) => s.id), c.decided.map((s) => s.id), c.scheduled.map((s) => s.id)]; };

test('通常動画: 完成品は保管、出すと決めたら決定、予約に入ったら予約済み。作りかけは数えない', () => {
  const policy = { release: { packs: [{ pack: 'e/b' }], shorts: [] } };
  const longforms = [lf('a'), lf('b'), lf('c', { status: 'approved', stocked: false }), lf('d', { status: 'scheduled', stocked: false, publishAt: '2027-01-19T03:15:00Z' }), lf('wip', { stocked: false }), lf('old', { status: 'published', stocked: false })];
  assert.deepEqual(pick(channelStock(input({ longforms, policy })), 'youtube-longform'), [['e/a'], ['e/b', 'e/c'], ['e/d']]);
});

test('ショート: 在庫は保管、出すと決めた作品と承認まで済んだ行は決定、投稿済みで公開前は予約済み', () => {
  const shorts = ['k1', 'k2', 'k3', 'k4', 'k5'].map((key) => ({ pack: 'e/a', key, stage: 'stocked' })).concat([{ pack: 'e/b', key: 'k1', stage: 'stocked' }, { pack: 'e/b', key: 'k2', stage: 'design' }]);
  const row = (key, extra) => ({ id: `e/a/youtube.short.${key}`, ...extra });
  const publications = [row('k2', { status: 'approved', publishAt: '2027-01-12T22:30:00Z' }), row('k3', { status: 'uploaded_private', platform: { id: 'x' }, publishAt: '2027-01-11T22:30:00Z' }), row('k4', { status: 'published', platform: { id: 'y' } }), row('k5', { status: 'draft' })];
  const policy = { release: { packs: [], shorts: [{ pack: 'e/b' }] } };
  assert.deepEqual(pick(channelStock(input({ shorts, publications, policy })), 'youtube-short'), [['e/a/youtube.short.k1', 'e/a/youtube.short.k5'], ['e/a/youtube.short.k2', 'e/b/youtube.short.k1'], ['e/a/youtube.short.k3']]);
});

test('X: 月次計画に載っていない下書きは保管、計画に載った下書きと承認済みは決定、予約に入れたら予約済み', () => {
  const t = (key, phase, extra = {}) => ({ id: `e/w/x.post.t0${key}`, exam: 'e', folder: '123-w', key: String(key), text: `本文 ${key}`, phase, publishAt: null, ...extra });
  const xPosts = [t(1, 'draft'), t(2, 'draft'), t(3, 'planned', { publishAt: '2027-01-15T10:00:00+09:00' }), t(4, 'queued', { publishAt: '2027-01-10T10:00:00+09:00' }), t(5, 'submitted', { publishAt: '2027-01-09T10:00:00+09:00' }), t(6, 'posted'), t(7, 'retired')];
  assert.deepEqual(pick(channelStock(input({ xPosts, xPlanned: new Set(['123-w#2']) })), 'x'), [['e/w/x.post.t01'], ['e/w/x.post.t03', 'e/w/x.post.t02'], ['e/w/x.post.t05', 'e/w/x.post.t04']]);
});

test('Instagram: stock は保管、queued は予約済み（Muse の投稿待ち）、posted は数えない', () => {
  const m = (folder, status, plannedAt = null) => ({ folder, post: { status, plannedAt, title: folder, registryId: null } });
  assert.deepEqual(pick(channelStock(input({ musePosts: [m('a', 'stock'), m('b', 'queued', '2027-01-21T20:30:00+09:00'), m('c', 'posted')] })), 'instagram'), [['a'], [], ['b']]);
});

test('週次の節: 判断の要るチャネルは 1 行ずつ決める。空欄・行の削除・節の削除は通らない', () => {
  const channels = channelStock(input({ musePosts: [{ folder: 'a', post: { status: 'stock', title: '題', registryId: null } }] }));
  const draft = renderStockSection(channels).join('\n');
  assert.match(draft, new RegExp(`^## ${STOCK_SECTION}$`, 'm'));
  assert.match(draft, /- 予約［instagram］Instagram（保管 1 本・出すと決めた 0 本・予約済み 0 本）: $/m);
  assert.match(draft, /- Instagram: 題（a）/);
  const judged = STOCK_CHANNELS.filter((c) => c.judged).length;
  assert.equal(stockSectionGaps(draft).length, judged);
  const fill = (text, id, verdict) => text.replace(new RegExp(`^(- 予約［${id}］.*本）): $`, 'm'), `$1: ${verdict}`);
  let done = fill(draft, 'instagram', '出す 1 本 — 題を 1/21 の夜に');
  done = fill(done, 'x', '出さない — 承認済みの 144 本が先');
  done = fill(done, 'youtube-short', '出さない — 保管が無い');
  assert.deepEqual(stockSectionGaps(done), []);
  assert.equal(stockSectionGaps(fill(draft, 'x', '出す')).length, judged, '本数と理由が無ければ通らない');
  assert.match(stockSectionGaps(done.replace(/^- 予約［x］.*\n/m, ''))[0], /X の予約の判断/);
  assert.match(stockSectionGaps('## 別の節\n')[0], /節/);
});

test('実物: 全チャネルを読め、同じ作品が 2 つの段階に入らない', () => {
  const channels = loadChannelStock(REPO_ROOT);
  assert.deepEqual(channels.map((c) => c.id), STOCK_CHANNELS.map((c) => c.id));
  for (const c of channels) {
    const ids = [...c.stock, ...c.decided, ...c.scheduled].map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, c.id);
    for (const s of c.stock) assert.equal(s.at ?? null, null, `${c.id} ${s.id}: 保管中は日時を持たない`);
  }
  console.log(`保管と予約: ${channels.map((c) => `${c.label} 保管 ${c.stock.length}・決定 ${c.decided.length}・予約済み ${c.scheduled.length}`).join(' / ')}`);
});
