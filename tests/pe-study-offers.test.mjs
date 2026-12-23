// 建設部門の教材選び（DN-1438）。守りたい事故: 購入済みの記事をもう一度買わせる案内／足りない範囲があるのに「そろう」と出す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toDataUrl } from './lib/load-ts.mjs';

const { articlesOf, articlesInRange, choosePeOffers } = await import(toDataUrl('src/lib/pe-study-offers.ts'));
const { products } = JSON.parse(readFileSync('config/products.json', 'utf8'));
const rows = new Map(products.map((p) => [p.id, p]));
const REQUIRED = 'pe-construction-required-magazine';
const subjects = products.filter((p) => /^pe-construction-.+-pack$/u.test(p.id) && p.catalog.published).map((p) => p.id.slice(16, -5));
const id = (key, kind) => `pe-construction-${key}-${kind}`;
const offersOf = (key) => [REQUIRED, id(key, 'magazine'), id(key, 'r08-set'), id(key, 'r07-set'), id(key, 'pack')]
  .filter((x) => rows.get(x)?.catalog.published).map((x) => ({ id: x, title: x, href: x, parts: articlesOf(rows, x) }));
const rangeOf = (key, range) => {
  const parts = Object.fromEntries(offersOf(key).map((o) => [o.id, o.parts]));
  return articlesInRange(range, parts[REQUIRED], parts[id(key, 'magazine')], { r08: parts[id(key, 'r08-set')], r07: parts[id(key, 'r07-set')] });
};
const pick = (key, range, bought) => choosePeOffers(offersOf(key), rangeOf(key, range), bought);

test('全科目 × 全範囲 × 購入済みの全組合せで、推奨は足りない記事をすべて収録し、重なりの数を正しく示す', () => {
  assert.equal(subjects.length, 11);
  let n = 0;
  for (const key of subjects) {
    const offers = offersOf(key);
    for (const range of ['all', 'r08', 'r07', 'elective', 'required']) {
      const wanted = rangeOf(key, range);
      if (!wanted.length) continue;
      for (let bits = 0; bits < 2 ** offers.length; bits += 1) {
        const held = offers.filter((_, i) => bits & (1 << i));
        const owned = new Set(held.flatMap((o) => o.parts));
        const lack = wanted.filter((a) => !owned.has(a));
        const r = choosePeOffers(offers, wanted, held.map((o) => o.id));
        assert.equal(r.needed, lack.length);
        if (!lack.length) assert.equal(r.recommended, null);
        else assert.ok(r.recommended && lack.every((a) => r.recommended.offer.parts.includes(a)), `${key} ${range} ${bits}`);
        for (const c of [r.recommended, r.alternative].filter(Boolean)) {
          assert.ok(!held.includes(c.offer), '購入済みを案内しない');
          assert.equal(c.overlap, c.offer.parts.filter((a) => owned.has(a)).length);
          assert.equal(c.missing, lack.filter((a) => !c.offer.parts.includes(a)).length);
        }
        n += 1;
      }
    }
  }
  assert.ok(n > 500, `検査 ${n} 通り`);
});

test('道路と土質: 必須を購入済みなら選択科目だけ、未購入ならパックを、重なりなしで案内する', () => {
  for (const key of ['road', 'geotechnical']) {
    const fresh = pick(key, 'all', []);
    assert.deepEqual([fresh.recommended.offer.id, fresh.recommended.overlap, fresh.alternative.offer.id], [id(key, 'pack'), 0, id(key, 'r08-set')]);
    const owned = pick(key, 'all', [REQUIRED]);
    assert.deepEqual([owned.recommended.offer.id, owned.recommended.overlap, owned.alternative], [id(key, 'magazine'), 0, null]);
    assert.equal(pick(key, 'all', [id(key, 'pack')]).needed, 0);
    assert.equal(pick(key, 'r08', []).recommended.offer.id, id(key, 'r08-set'));
  }
});

test('年度のセットを購入済みで全年度を選ぶと、重なる 4 記事を隠さず、重なりのない年度を比較に出す', () => {
  const r = pick('road', 'all', [id('road', 'r08-set')]);
  assert.deepEqual([r.recommended.offer.id, r.recommended.overlap], [id('road', 'pack'), 4]);
  assert.deepEqual([r.alternative.offer.id, r.alternative.overlap], [id('road', 'r07-set'), 0]);
});

test('道路と土質: 重なりなしでそろう組合せ（複数の教材を含む）があるのに、重なる 1 件を勧めない', () => {
  for (const key of ['road', 'geotechnical']) {
    const offers = offersOf(key);
    for (const range of ['all', 'r08', 'r07', 'elective', 'required']) {
      const wanted = rangeOf(key, range);
      for (let bits = 0; bits < 2 ** offers.length; bits += 1) {
        const held = offers.filter((_, i) => bits & (1 << i));
        const owned = new Set(held.flatMap((o) => o.parts));
        const lack = wanted.filter((a) => !owned.has(a));
        if (!lack.length) continue;
        const { recommended } = choosePeOffers(offers, wanted, held.map((o) => o.id));
        const rest = offers.filter((o) => !held.includes(o));
        for (let pickBits = 1; pickBits < 2 ** rest.length; pickBits += 1) {
          const parts = rest.filter((_, i) => pickBits & (1 << i)).flatMap((o) => o.parts);
          const union = new Set(parts);
          if (!lack.every((a) => union.has(a))) continue;
          const overlap = parts.length - union.size + [...union].filter((a) => owned.has(a)).length;
          assert.ok(recommended.overlap <= overlap, `${key} ${range} ${bits}`);
        }
      }
    }
  }
});

test('構成が循環する・記事が無い教材は案内を作らずに止まる', () => {
  assert.throws(() => articlesOf(new Map([['a', { id: 'a', includes: ['a'] }]]), 'a'));
  assert.throws(() => articlesOf(new Map([['a', { id: 'a', members: [] }]]), 'a'));
});
