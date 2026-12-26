// 建設部門の教材選び（DN-1438）。守りたい事故: 購入済みの記事をもう一度買わせる案内／足りない範囲があるのに「そろう」と出す／過去問と予想の取り違え。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toDataUrl } from './lib/load-ts.mjs';
import { classifyPeArticle, collectPeArticles } from '../scripts/lib/pe-study-articles.mjs';

const { articlesOf, choosePeOffers, isAnswer, peArticleLabel, wantedArticles } = await import(toDataUrl('src/lib/pe-study-offers.ts'));
const { products } = JSON.parse(readFileSync('config/products.json', 'utf8'));
const table = JSON.parse(readFileSync('src/config/pe-construction-articles.json', 'utf8')).articles;
const rows = new Map(products.map((p) => [p.id, p]));
const REQUIRED = 'pe-construction-required-magazine';
const subjects = products.filter((p) => /^pe-construction-.+-pack$/u.test(p.id) && p.catalog.published).map((p) => p.id.slice(16, -5));
const id = (key, kind) => `pe-construction-${key}-${kind}`;
const partsOf = (productId) => articlesOf(rows, productId).map((ref) => table[ref]).filter(isAnswer);
const offersOf = (key) => [REQUIRED, id(key, 'magazine'), id(key, 'r08-set'), id(key, 'r07-set'), id(key, 'pack')]
  .filter((x) => rows.get(x)?.catalog.published).map((x) => ({ id: x, title: x, href: x, parts: partsOf(x).map((a) => a.id) }));
const required = partsOf(REQUIRED);
const electiveOf = (key) => partsOf(id(key, 'magazine'));
const poolOf = (key) => new Set([...required, ...electiveOf(key)].map((a) => a.id));
const rangeOf = (key, range, kind = 'both') => wantedArticles(range, kind, required, electiveOf(key)).map((a) => a.id);
const pick = (key, range, bought, held = [], kind = 'both') => choosePeOffers(offersOf(key), rangeOf(key, range, kind), bought, held, poolOf(key));
const ids = (plan) => plan.offers.map((o) => o.id);
const SCOPES = [...['all', 'elective', 'required'].flatMap((r) => ['both', 'past', 'r09'].map((k) => [r, k])), ['r08', 'both'], ['r07', 'both']];

/** 画面の値を使わず、集合の差だけで案を検算する */
function verify(offers, wanted, boughtIds, held, r, label) {
  const owned = new Set([...held, ...offers.filter((o) => boughtIds.includes(o.id)).flatMap((o) => o.parts)]);
  const lack = [...new Set(wanted)].filter((a) => !owned.has(a));
  assert.equal(r.needed, lack.length, label);
  if (!lack.length) { assert.equal(r.recommended, null, label); assert.equal(r.alternative, null, label); return; }
  assert.ok(r.recommended, `${label} 推奨がない`);
  assert.equal(r.recommended.missing, 0, label);
  for (const p of [r.recommended, r.alternative].filter(Boolean)) {
    const all = [...p.offers.flatMap((o) => o.parts), ...p.singles];
    const unique = new Set(all);
    assert.ok(all.length, label);
    assert.ok(p.offers.every((o) => offers.includes(o) && !boughtIds.includes(o.id)), `${label} 購入済み・一覧に無い教材を案内した`);
    assert.ok(p.singles.every((a) => !owned.has(a)), `${label} 持っている単品を案内した`);
    assert.equal(p.missing, lack.filter((a) => !unique.has(a)).length, label);
    assert.equal(p.overlap, all.length - unique.size + [...unique].filter((a) => owned.has(a)).length, label);
    assert.equal(p.extra, [...unique].filter((a) => !owned.has(a) && !wanted.includes(a)).length, label);
  }
}

test('全11科目 × 全範囲 × 購入済みの全組合せ × 単品の混在で、不足・重なり・範囲外の数が独立の計算と一致する', () => {
  assert.equal(subjects.length, 11);
  let n = 0;
  for (const key of subjects) {
    const offers = offersOf(key);
    const e = electiveOf(key);
    // 単品なし／必須1本／選択を1本おき／選択の全部だけ欠けが1本
    const singles = [[], [required[0].id], e.filter((_, i) => i % 2).map((a) => a.id), e.slice(1).map((a) => a.id)];
    for (const [range, kind] of SCOPES) {
      const wanted = rangeOf(key, range, kind);
      assert.ok(wanted.length, `${key} ${range} ${kind} の対象が 0 件`);
      for (let bits = 0; bits < 2 ** offers.length; bits += 1) {
        const boughtIds = offers.filter((_, i) => bits & (1 << i)).map((o) => o.id);
        for (const held of singles) {
          verify(offers, wanted, boughtIds, held, choosePeOffers(offers, wanted, boughtIds, held, poolOf(key)), `${key} ${range}/${kind} ${boughtIds} 単品${held.length}`);
          n += 1;
        }
      }
    }
  }
  assert.ok(n > 5000, `検査 ${n} 通り`);
});

test('道路と土質 × 手持ち5状態（なし・必須のみ・年度のみ・単品混在・すべて）の案内', () => {
  for (const key of ['road', 'geotechnical']) {
    const fresh = pick(key, 'all', []);
    assert.deepEqual([ids(fresh.recommended), fresh.recommended.overlap, ids(fresh.alternative)], [[id(key, 'pack')], 0, [id(key, 'r08-set')]]);
    const owned = pick(key, 'all', [REQUIRED]);
    assert.deepEqual([ids(owned.recommended), owned.recommended.overlap], [[id(key, 'magazine')], 0]);
    const set = pick(key, 'all', [id(key, 'r08-set')]);
    assert.deepEqual([ids(set.recommended), set.recommended.overlap], [[id(key, 'pack')], 4]);
    assert.deepEqual([ids(set.alternative), set.alternative.overlap], [[id(key, 'r07-set')], 0]);
    // 選択科目を買い、必須Iを1本だけ残して単品で持っている人には、残り1本の単品だけを勧める
    const mixed = pick(key, 'all', [id(key, 'magazine')], required.slice(1).map((a) => a.id));
    assert.deepEqual([ids(mixed.recommended), mixed.recommended.singles, mixed.recommended.overlap, mixed.recommended.extra], [[], [required[0].id], 0, 0]);
    assert.equal(pick(key, 'all', [id(key, 'pack')]).needed, 0);
  }
});

test('単品を全部持っていれば購入不要。同じ記事をセットと単品の両方で持っていても二重に引かない', () => {
  const all = [...required, ...electiveOf('road')].map((a) => a.id);
  assert.equal(pick('road', 'all', [], all).needed, 0);
  const twice = pick('road', 'all', [REQUIRED], [required[0].id]);
  assert.equal(twice.needed, electiveOf('road').length);
});

test('年度のセットが無い科目でも1年分を選べ、単品4本を範囲外の記事なしで案内する', () => {
  const without = subjects.filter((key) => !rows.has(id(key, 'r08-set')));
  assert.ok(without.length > 0);
  for (const key of without) {
    const { recommended } = pick(key, 'r08', []);
    assert.deepEqual([recommended.offers.length, recommended.singles.length, recommended.extra], [0, 4, 0], key);
  }
  for (const key of subjects.filter((k) => rows.has(id(k, 'r08-set')))) {
    assert.deepEqual(rangeOf(key, 'r08').sort(), [...offersOf(key).find((o) => o.id === id(key, 'r08-set')).parts].sort(), `${key} 年度のセットと年度の絞り込みが食い違う`);
    assert.deepEqual(ids(pick(key, 'r08', []).recommended), [id(key, 'r08-set')]);
  }
});

test('過去問だけに予想が、令和9年度の予想だけに過去問や令和8年度の予想が混ざらない', () => {
  const byId = new Map(Object.values(table).map((a) => [a.id, a]));
  for (const key of subjects) {
    const past = rangeOf(key, 'all', 'past').map((a) => byId.get(a));
    const r09 = rangeOf(key, 'all', 'r09').map((a) => byId.get(a));
    assert.ok(past.every((a) => a.kind === 'past') && r09.every((a) => a.kind === 'yosou' && a.year === 'r09'));
    assert.deepEqual([past.length, r09.length], [24, 9], key);
    const { recommended } = pick(key, 'elective', [], [], 'r09');
    assert.deepEqual([recommended.offers.length, recommended.singles.length], [0, 3], key);
  }
});

test('分類できない題名は推測で分けない。絞り込んだ範囲には入れず、全範囲にだけ残す', () => {
  assert.deepEqual(classifyPeArticle('技術士 建設部門｜道路の答案集'), { year: null, kind: null, section: null });
  assert.deepEqual(classifyPeArticle('技術士 建設部門｜道路 R9予想 選択科目III 予想問題（III-1・III-2）'), { year: 'r09', kind: 'yosou', section: 'III' });
  assert.deepEqual(classifyPeArticle('技術士 建設部門｜必須科目 I R03 模範解答'), { year: 'r03', kind: 'past', section: 'I' });
  const odd = { id: 'nx', year: null, kind: null, section: null };
  for (const [range, kind] of SCOPES) assert.equal(wantedArticles(range, kind, [odd], []).length, ['all', 'required'].includes(range) && kind === 'both' ? 1 : 0);
  assert.match(peArticleLabel(odd), /確認/u);
});

test('架空の商品: 売り場から外れた教材や単品で買えない記事を案に出さず、改題しても結果は変わらない', () => {
  const o = (key, ...parts) => ({ id: key, title: key, href: key, parts });
  const none = choosePeOffers([o('a', 'n1')], ['n1', 'n2'], [], [], new Set(['n1']));
  assert.deepEqual([none.needed, none.recommended, none.alternative], [2, null, null]);
  const base = [o('a', 'n1', 'n2'), o('b', 'n2', 'n3'), o('ab', 'n1', 'n2', 'n3')];
  const before = choosePeOffers(base, ['n1', 'n2', 'n3'], ['a']);
  const renamed = choosePeOffers(base.map((x) => ({ ...x, title: '改題 ' + x.id })), ['n1', 'n2', 'n3'], ['a']);
  assert.deepEqual([ids(before.recommended), before.recommended.overlap], [['b'], 1]);
  assert.deepEqual(ids(renamed.recommended), ids(before.recommended));
  assert.equal(choosePeOffers(base, [], []).needed, 0);
  assert.equal(choosePeOffers(base, ['n1', 'n2', 'n3'], ['a'], [], new Set(['n3'])).recommended.singles[0], 'n3');
});

test('道路と土質: 重なりなしでそろう組合せ（複数の教材を含む）があるのに、重なる案を勧めない', () => {
  for (const key of ['road', 'geotechnical']) {
    const offers = offersOf(key);
    for (const [range, kind] of SCOPES) {
      const wanted = rangeOf(key, range, kind);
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

test('対応表は収録の全記事を持ち、販売先の分からない記事と分類できない記事が無い', () => {
  const { articles, missing } = collectPeArticles({
    products, published: JSON.parse(readFileSync('.claude/state/note-published.json', 'utf8')).items,
    magazines: JSON.parse(readFileSync('data/note/magazines.json', 'utf8')).magazines,
  });
  assert.deepEqual(missing, []);
  // 題名の言い回し（テーマ）は週次の取得で先に変わることがあるので、選択の結果に効く項目だけを突き合わせる
  const core = (rowsOf) => Object.fromEntries(Object.entries(rowsOf).map(([ref, a]) => [ref, [a.id, a.year, a.kind, a.section]]));
  assert.deepEqual(core(table), core(articles), 'npm run build-pe-study-articles を実行する');
  assert.ok(Object.keys(table).length >= 288);
  assert.ok(Object.values(table).filter(isAnswer).every((a) => a.year && a.kind && a.section));
  assert.ok(Object.values(table).every((a) => a.section && /^n[0-9a-f]{12}$/u.test(a.id)));
  // 特典の練習帳を不足に数えると、解答を全部持つ人に買い足しを勧めてしまう
  assert.ok(Object.values(table).some((a) => a.kind === 'workbook'));
  assert.ok(required.every((a) => a.kind !== 'workbook'));
});
