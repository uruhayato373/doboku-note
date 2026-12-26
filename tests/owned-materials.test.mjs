// 手持ち判定（H1）。守りたい事故: 持っている中身をもう一度買わせる／収録が分からないのに「足りる・足りない」を言い切る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toDataUrl } from './lib/load-ts.mjs';

const { unitsOf, judgeOwned, sharedSources, basisIds } = await import(toDataUrl('src/lib/owned-materials.ts'));
const { products } = JSON.parse(readFileSync('config/products.json', 'utf8'));
const rows = new Map(products.map((p) => [p.id, p]));
const QUALS = ['pe-comprehensive-management', 'civil-construction-1', 'civil-construction-2'];
const offersOf = (q) => products.filter((p) => p.channel === 'note' && p.qualification === q && p.catalog.published && !p.catalog.retiredAt && !p.catalog.shelvedAt)
  .flatMap((p) => { const parts = unitsOf(rows, p.id); return parts ? [{ id: p.id, title: p.id, href: p.id, parts }] : []; });

test('総監・1級・2級の販売中の教材は、持っていれば同じ範囲が購入不要になり、案に持っているものが出ない', () => {
  let checked = 0;
  for (const q of QUALS) {
    const offers = offersOf(q);
    assert.ok(offers.length >= 5, `${q} の販売中の教材が ${offers.length} 件`);
    for (const own of offers) {
      assert.equal(judgeOwned(offers.filter((o) => o !== own), own.parts, own.parts, false).status, 'enough', own.id);
      for (const goal of offers) {
        const r = judgeOwned(offers.filter((o) => o !== own), goal.parts, own.parts, false);
        if (r.status === 'buy') assert.ok(r.plan.offers.every((o) => o !== own), `${own.id} → ${goal.id}`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 500, `検査 ${checked} 通り`);
});

test('パックを持っていれば中身の単品は買わせない', () => {
  const offers = offersOf('civil-construction-2');
  const pack = offers.find((o) => o.id === 'civil-2-niji-marugoto-pack');
  for (const id of ['civil-2-gakka-kijutsu', 'civil-2-experience-essay', 'civil-2-koji-bank']) {
    assert.equal(judgeOwned(offers, unitsOf(rows, id), pack.parts, false).status, 'enough', id);
  }
});

test('収録の記録が無いセットは不明。不明な手持ちがあれば案を出さない', () => {
  assert.equal(unitsOf(new Map([['s', { id: 's', tier: 'magazine' }]]), 's'), null);
  assert.deepEqual(unitsOf(new Map([['s', { id: 's', tier: 'single' }]]), 's'), ['s']);
  assert.equal(unitsOf(new Map([['p', { id: 'p', includes: ['s'] }], ['s', { id: 's', tier: 'pack' }]]), 'p'), null);
  const offers = [{ id: 'a', title: 'a', href: 'a', parts: ['1', '2'] }];
  assert.deepEqual([judgeOwned(offers, ['1', '2'], [], true).status, judgeOwned(offers, ['1', '2'], [], true).plan], ['unknown', null]);
  assert.equal(judgeOwned([], ['1'], [], false).status, 'none');
});

test('3点以上が要る広い範囲でも、そろう案と重なりを数える', () => {
  const o = (id, ...parts) => ({ id, title: id, href: id, parts });
  const r = judgeOwned([o('a', '1', '2'), o('b', '3', '4'), o('c', '5', '6', '1')], ['1', '2', '3', '4', '5', '6'], [], false);
  assert.deepEqual([r.status, r.plan.offers.length, r.plan.missing, r.plan.overlap], ['buy', 3, 0, 1]);
});

test('同じ記事が原稿のパスと note: の両方の書き方で収録されていない（重なりの数え落としを防ぐ）', () => {
  const published = JSON.parse(readFileSync('.claude/state/note-published.json', 'utf8')).items;
  const members = new Set(products.filter((p) => p.channel === 'note' && QUALS.includes(p.qualification)).flatMap((p) => p.members ?? []));
  const refs = [...members].filter((m) => m.startsWith('note:'));
  assert.ok(members.size > 400, `収録 ${members.size} 件`);
  for (const ref of refs) assert.ok(!members.has(published.find((x) => x.noteId === ref.slice(5))?.path), ref);
});

test('Kindle は原稿が同じ記事だけを重なりに数え、サイトの過去問から作った本は不明のまま', () => {
  const notes = new Set(products.filter((p) => p.channel === 'note' && QUALS.includes(p.qualification)).flatMap((p) => p.members ?? []));
  const sourcesOf = (id) => JSON.parse(readFileSync(`content/kindle/books/${id}/spec.json`, 'utf8')).sources;
  for (const id of ['i-01', 'j-01', 'j-03']) assert.ok(sharedSources(sourcesOf(id), notes)?.length >= 3, id);
  for (const id of ['e-02', 'b-reiwa']) assert.equal(sharedSources(sourcesOf(id), notes), null, id);
});

test('ココナラの同じ中身は台帳の指定だけ。内訳を選ぶ出品は特定しない', () => {
  assert.deepEqual(basisIds('pack | a + b'), ['pack']);
  assert.deepEqual(basisIds('a + b'), ['a', 'b']);
  assert.deepEqual(basisIds('each: a | b'), []);
});
