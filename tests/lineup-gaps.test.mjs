import test from 'node:test';
import assert from 'node:assert/strict';
import { lineupGaps, productState, renderLineupGaps } from '../scripts/lib/lineup-gaps.mjs';
import { readDataset } from '../scripts/lib/dataset-io.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const product = (id, channel, qualification, stage, catalog) => ({ id, channel, qualification, stage, tier: 'x', catalog });
const calendar = { exams: { a: { events: { second: { date: '2027-10-01' }, written: { date: '2026-07-01' } } }, b: { events: { exam: { date: '2027-03-01' } } } } };

test('日程の近い順に並べ、未登録の日付は推測せず後ろに置く。適用外には理由が付く', () => {
  const r = lineupGaps({
    today: '2026-12-26', calendar, priority: ['a'],
    products: [
      product('a-written', 'note', 'a', 'written', { published: true }),
      product('a-second', 'note', 'a', 'second', { published: true }),
      product('b-new', 'kindle', 'b', 'written', { status: 'ready' }),
      product('old', 'note', 'a', 'second', { published: true, retiredAt: '2026-11-01' }),
      product('v1', 'kindle', 'a', 'first', { status: 'live' }),
      product('v0', 'kindle', 'a', 'first', { status: 'unpublished', supersededBy: 'v1' }),
      product('c-pause', 'coconala', 'a', 'second', { status: 'paused', resumeOn: '2027-07-01' }),
    ],
  });
  assert.equal(r.total, 7);
  assert.deepEqual(r.remaining.map((x) => [x.id, x.nextExam]), [['b-new', '2027-03-01'], ['a-second', '2027-10-01'], ['c-pause', '2027-10-01'], ['v1', null], ['a-written', null]]);
  assert.deepEqual(r.excluded.map((x) => [x.id, x.excluded]), [['old', '退役した商品'], ['v0', '後継版へ置き換えた']]);
  assert.equal(productState(product('x', 'coconala', 'a', 'second', { status: 'paused', pauseReason: 'retired' })).excluded, '出品を終えた');
});

test('正本の全件が、残りか適用外のどちらかに 1 回だけ入り、表に価格を書かない', () => {
  const products = readDataset(REPO_ROOT, 'config.products').products;
  const r = lineupGaps({ products, calendar: readDataset(REPO_ROOT, 'config.exam-calendar'), today: '2026-12-26' });
  assert.equal(r.remaining.length + r.excluded.length, products.length);
  assert.ok(r.remaining.every((x) => x.action), '状態ごとの次の一手が欠けていない');
  assert.doesNotMatch(renderLineupGaps(r, { today: '2026-12-26', all: true }), /¥|円/);
});
