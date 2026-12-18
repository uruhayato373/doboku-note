// 経審の技術職員数値（/tools/keishin-gijutsusha-score）。持ち点・換算表・上がったときの差・0 人と上限の扱いを固定する（DN-1121）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STAFF_CLASSES, Z1_TABLE, Z1_MAX, MAX_COUNT, sanitizeCount, staffValue, z1Score, promotion, pEffectOfZ1 } from '../src/lib/keishin-gijutsusha-score.mjs';

test('区分ごとの持ち点は 6・5・4・3・2・1 点', () => {
  assert.deepEqual(STAFF_CLASSES.map((c) => [c.key, c.points]), [['kanri', 6], ['first', 5], ['assistant', 4], ['skilled', 3], ['second', 2], ['other', 1]]);
});

test('技術職員数値は人数 × 持ち点の合計', () => {
  assert.equal(staffValue({ kanri: 1, first: 1, assistant: 1, skilled: 1, second: 1, other: 1 }), 21);
  assert.equal(staffValue({ kanri: 2, second: 3 }), 18);
  assert.equal(staffValue({}), 0);
});

test('0 人・空・負・小数・数でない値は 0 か切り捨て、上限でそろえる', () => {
  assert.equal(sanitizeCount(''), 0);
  assert.equal(sanitizeCount('-3'), 0);
  assert.equal(sanitizeCount('abc'), 0);
  assert.equal(sanitizeCount(2.9), 2);
  assert.equal(sanitizeCount(1e9), MAX_COUNT);
  assert.equal(staffValue({ kanri: -5, first: 'x' }), 0);
});

test('Z1 の換算: 表の各段の境目と端数の切り捨て', () => {
  assert.equal(z1Score(0), 510);
  assert.equal(z1Score(4), Math.floor((62 * 4) / 5 + 510));
  assert.equal(z1Score(5), 572);
  assert.equal(z1Score(21), 766, '20 以上 30 未満の段: 62×21÷10+636 の切り捨て');
  assert.equal(z1Score(15499), Math.floor((62 * 15499) / 3570 + 2065));
  assert.equal(z1Score(15500), Z1_MAX);
  assert.equal(z1Score(99999), Z1_MAX);
});

test('換算表は取り違えを防ぐため、段の境目でつながり、数値が増えても下がらない', () => {
  assert.equal(Z1_TABLE.length, 29);
  for (let i = 0; i < Z1_TABLE.length - 1; i++) {
    const [lower, num, den, add] = Z1_TABLE[i];
    const [, num2, den2, add2] = Z1_TABLE[i + 1];
    const upper = (num2 * lower) / den2 + add2; // 下の段を上限の値で計算したもの
    const here = (num * lower) / den + add;
    assert.ok(Math.abs(upper - here) < 1.5, `段 ${i + 1} の下限 ${lower} で段が飛ぶ（${here} と ${upper}）`);
  }
  let prev = -1;
  for (let v = 0; v <= 16000; v++) {
    const z = z1Score(v);
    assert.ok(z >= prev, `数値 ${v} で評点が下がる`);
    prev = z;
  }
  assert.equal(z1Score(16000), Z1_MAX);
});

test('2級の 1 人が 1級（監理受講者でない）になると数値は 3、1級監理受講者なら 4 増える', () => {
  const counts = { first: 2, second: 4, other: 3 };
  const toFirst = promotion(counts, 'second', 'first');
  assert.equal(toFirst.deltaValue, 3);
  assert.equal(toFirst.valueBefore, 2 * 5 + 4 * 2 + 3);
  assert.equal(toFirst.valueAfter, toFirst.valueBefore + 3);
  assert.equal(toFirst.deltaZ1, toFirst.z1After - toFirst.z1Before);
  assert.equal(promotion(counts, 'second', 'kanri').deltaValue, 4);
});

test('昇格元が 0 人なら null、上限（15,500 以上）では評点の差が 0', () => {
  assert.equal(promotion({ first: 3 }, 'second', 'first'), null);
  const big = promotion({ second: 8000 }, 'second', 'first');
  assert.equal(big.z1Before, Z1_MAX);
  assert.equal(big.deltaZ1, 0);
});

test('P への目安は Z1 の差 × 0.2', () => {
  assert.equal(pEffectOfZ1(100), 20);
});
