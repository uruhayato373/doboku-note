// tests/product-lineup.test.mjs
//
// 商品ラインナップ（資格 × 試験区分 × チャネル）の分類ロジックの単体テスト。
// 要点は「ルールに当たらない商品を黙って落とさず unclassified に残す」ことと、
// 実 config が自己整合している（未定義マス・不正な正規表現が無い）こと。

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  loadLineupConfig,
  validateLineupConfig,
  classifyProduct,
  buildLineup,
  cellKeys,
  withStages,
  unclassifiedProducts,
  classifySale,
  lineupKey,
} from '../scripts/lib/product-lineup.mjs';
import { loadProducts } from '../scripts/lib/product-registry.mjs';

const CONFIG = {
  qualifications: [
    { id: 'civil-1', label: '1級', stages: [{ id: 'first', label: '一次' }, { id: 'second', label: '二次' }] },
    { id: 'pe', label: '技術士', stages: [{ id: 'written', label: '筆記' }] },
  ],
  channels: [{ id: 'note', label: 'note' }, { id: 'app', label: 'アプリ' }],
  rules: {
    note: [
      { match: '^civil-1-takuitsu', cells: ['civil-1:first'] },
      { match: '^civil-1-', cells: ['civil-1:second'] },
      { match: '^both-', cells: ['civil-1:second', 'pe:written'] },
    ],
  },
  apps: [{ id: 'ios-x', cells: ['pe:written'] }],
};

test('実 config は自己整合している', () => {
  const config = loadLineupConfig();
  assert.deepEqual(validateLineupConfig(config), []);
  assert.ok(cellKeys(config).length > 0);
});

test('最初に一致したルールを採る', () => {
  assert.deepEqual(classifyProduct(CONFIG.rules.note, 'civil-1-takuitsu-pdf'), ['civil-1:first']);
  assert.deepEqual(classifyProduct(CONFIG.rules.note, 'civil-1-anki'), ['civil-1:second']);
  assert.equal(classifyProduct(CONFIG.rules.note, 'unknown-x'), null);
  assert.equal(classifyProduct(undefined, 'civil-1-anki'), null);
});

test('buildLineup: 複数マス・明示 cells・未分類', () => {
  const { rows, unclassified } = buildLineup(CONFIG, [
    { channel: 'note', id: 'civil-1-takuitsu-pdf' },
    { channel: 'note', id: 'both-pack' },
    { channel: 'note', id: 'mystery' },
    { channel: 'app', id: 'ios-x', cells: ['pe:written'] },
    { channel: 'app', id: 'no-rule-app' },
  ]);
  const row = (k) => rows.find((r) => r.key === k);
  assert.deepEqual(row('civil-1:first').byChannel.note.map((i) => i.id), ['civil-1-takuitsu-pdf']);
  assert.deepEqual(row('civil-1:second').byChannel.note.map((i) => i.id), ['both-pack']);
  assert.deepEqual(row('pe:written').byChannel.note.map((i) => i.id), ['both-pack']);
  assert.deepEqual(row('pe:written').byChannel.app.map((i) => i.id), ['ios-x']);
  assert.deepEqual(unclassified.map((i) => i.id), ['mystery', 'no-rule-app']);
  assert.equal(row('civil-1:first').isFirstStage, true);
  assert.equal(row('civil-1:second').stageCount, 2);
});

test('validateLineupConfig: 未定義マス・不正な正規表現・未知チャネルを検出する', () => {
  const bad = {
    ...CONFIG,
    rules: { note: [{ match: '(', cells: ['civil-1:third'] }], x: [] },
    apps: [{ id: 'a', cells: [] }],
  };
  const errors = validateLineupConfig(bad);
  assert.ok(errors.some((e) => e.includes('正規表現が不正')));
  assert.ok(errors.some((e) => e.includes('未定義のマス civil-1:third')));
  assert.ok(errors.some((e) => e.includes('rules.x')));
  assert.ok(errors.some((e) => e.includes('apps.a: cells が空')));
});

test('classifySale: 売上の接頭辞を外し、salesRules → rules.note の順で写す', () => {
  const config = { salesRules: [{ match: '^bk-', cells: ['b:written'] }], rules: { note: [{ match: '^civil-1-', cells: ['c:second'] }] } };
  assert.deepEqual(classifySale(config, 'article:bk-road-r8'), ['b:written']);
  assert.deepEqual(classifySale(config, 'membership:civil-1-lab'), ['c:second']);
  assert.equal(classifySale(config, 'article:unknown'), null);
});

test('withStages: 試験区分は exam-formats から付け、無い資格は検査で止める', () => {
  const stages = new Map([['civil-1', [{ id: 'first', label: '一次' }]]]);
  const config = withStages({ qualifications: [{ id: 'civil-1' }, { id: 'nofmt' }], channels: [], rules: {} }, stages);
  assert.deepEqual(config.qualifications[0].stages, [{ id: 'first', label: '一次' }]);
  assert.deepEqual(config.qualifications[1].stages, []);
  assert.ok(validateLineupConfig(config).some((e) => e.includes('nofmt: 試験区分が無い')));
});

test('unclassifiedProducts: 規則に当たらない商品を返し、Kindle は書籍 id（catalog.id）で引く', () => {
  const rules = {
    coconala: [{ match: '^coconala-pe-construction-', cells: ['pe:written'] }],
    kindle: [{ match: '^e-01$', cells: ['civil-1:first'] }],
    note: [{ match: '^civil-1-', cells: ['civil-1:second'] }],
  };
  const products = [
    { id: 'civil-1-pack', channel: 'note', catalog: {} },
    { id: 'coconala-pe-construction-tensaku', channel: 'coconala', catalog: {} },
    { id: 'coconala-pe-water-tensaku', channel: 'coconala', catalog: {} },
    { id: 'kindle-e-01', channel: 'kindle', catalog: { id: 'e-01' } },
    { id: 'kindle-e-01-r03', channel: 'kindle', catalog: { id: 'e-01-r03' } },
  ];
  assert.deepEqual(unclassifiedProducts({ rules }, products), [
    { id: 'coconala-pe-water-tensaku', channel: 'coconala', key: 'coconala-pe-water-tensaku' },
    { id: 'kindle-e-01-r03', channel: 'kindle', key: 'e-01-r03' },
  ]);
  // 2026-12-01 に足した形の規則なら当たる
  const fixed = { rules: { ...rules, coconala: [...rules.coconala, { match: '^coconala-pe-water-', cells: ['pe:written'] }], kindle: [{ match: '^e-01(-|$)', cells: ['civil-1:first'] }] } };
  assert.deepEqual(unclassifiedProducts(fixed, products), []);
  // 規則の無いチャネルの商品は全部が未分類（黙って落とさない）
  assert.equal(unclassifiedProducts({ rules: {} }, products).length, products.length);
});

test('実データ: 商品の正本の全商品がラインナップの規則に当たる（検査対象 0 件を合格にしない）', () => {
  const { products, errors } = loadProducts();
  assert.deepEqual(errors, []);
  for (const channel of ['note', 'coconala', 'kindle']) assert.ok(products.some((p) => p.channel === channel), `${channel} の商品を読めていない`);
  assert.deepEqual(unclassifiedProducts(loadLineupConfig(), products), []);
});

test('実データ: 単一の資格区分を持つ商品は、そのマスに分類される', () => {
  const config = loadLineupConfig();
  const known = new Set(cellKeys(config));
  const owned = loadProducts().products.filter((p) => known.has(`${p.qualification}:${p.stage}`));
  assert.ok(owned.length > 0);
  const wrong = owned.filter((p) => !classifyProduct(config.rules[p.channel], lineupKey(p))?.includes(`${p.qualification}:${p.stage}`));
  assert.deepEqual(wrong.map((p) => p.id), []);
});

test('1級土木の一次セットは、収録する過去問PDF・出る順ノートと同じ一次だけに属する', () => {
  const rules = loadLineupConfig().rules.note;
  for (const id of ['civil-1-ichiji-pack', 'civil-1-takuitsu-pdf', 'civil-1-ichiji-ronten']) {
    assert.deepEqual(classifyProduct(rules, id), ['civil-construction-1:first'], id);
  }
  assert.deepEqual(classifyProduct(rules, 'civil-1-anki-note'), ['civil-construction-1:second']);
});

test('管工事: 級を名乗る商品はその級だけ、共通の商品は両級の二次に属する', () => {
  const config = loadLineupConfig();
  const both = ['pipe-work-1:second', 'pipe-work-2:second'];
  assert.deepEqual(classifyProduct(config.rules.note, 'pipe-work-1-r8-yosou'), [both[0]]);
  assert.deepEqual(classifyProduct(config.rules.note, 'pipe-work-2-r9-yosou'), [both[1]]);
  assert.deepEqual(classifyProduct(config.rules.note, 'pipe-work-sekou-kijutsu-bank'), both);
  assert.deepEqual(classifySale(config, 'article:pipe-work-1-r8-yosou'), [both[0]]);
});
