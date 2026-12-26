import assert from 'node:assert/strict';
import { test } from 'node:test';

import { horizontalEquivalent } from '../src/lib/concrete-pump-plan.mjs';
import { judgeGasWeld } from '../src/lib/rebar-splice-check.mjs';

const measured = {
  bulgeDiameter: '33',
  bulgeLength: '26',
  offset: '3',
  eccentricity: '2',
  bendAngle: '1',
  oneSideBulge: '3',
};
const gas = (over = {}) => judgeGasWeld({ diameter: '22', otherDiameter: '22', measured, ...over });

test('ガス圧接: 既定値は合格', () => {
  assert.equal(gas().verdict, 'pass');
});

test('ガス圧接: 径の空欄・0・実測値の空欄や負数は未判定', () => {
  for (const over of [
    { diameter: '' },
    { diameter: '0' },
    { otherDiameter: '' },
    { measured: { ...measured, bulgeLength: '' } },
    { measured: { ...measured, offset: '-1' } },
  ]) {
    assert.equal(gas(over).verdict, 'incomplete', JSON.stringify(over));
  }
  assert.ok(gas({ diameter: '' }).rows.every((r) => r.pass === null));
  assert.equal(gas({ diameter: '' }).rows.length, 6);
});

test('ガス圧接: D22 と D32 の組は合格にしない（D41 と D51 は除く）', () => {
  const rejected = gas({ otherDiameter: '32' });
  assert.equal(rejected.diffRejected, true);
  assert.equal(rejected.verdict, 'rejected');
  assert.equal(judgeGasWeld({ diameter: '41', otherDiameter: '51', measured }).diffRejected, false);
});

test('ガス圧接: 画面の基準値をそのまま入れると合格になる', () => {
  for (const diameter of ['13', '16', '19', '22', '25', '29', '32', '35', '38', '41', '51']) {
    const shown = judgeGasWeld({ diameter, otherDiameter: diameter, measured }).rows;
    const atLimit = Object.fromEntries(shown.map((r) => [r.key, r.criterion.match(/^[\d.]+/)[0]]));
    const result = judgeGasWeld({ diameter, otherDiameter: diameter, measured: atLimit });
    assert.equal(result.verdict, 'pass', `D${diameter} ${JSON.stringify(atLimit)}`);
  }
  assert.equal(gas().rows[1].criterion, '24.2 mm 以上');
  assert.equal(gas({ diameter: '19' }).rows[2].criterion, '4.75 mm 以下');
});

const route = { horizDist: '60', vertRise: '8', bendCount: '2', hoseCount: '1' };

test('圧送: 水平距離の空欄・負数では合計と適否を出さない', () => {
  assert.equal(horizontalEquivalent(route).total, 124);
  for (const key of Object.keys(route)) {
    for (const value of ['', '-1']) {
      const result = horizontalEquivalent({ ...route, [key]: value });
      assert.equal(result.total, null, `${key}=${value}`);
      assert.equal(result.withinLimit, null, `${key}=${value}`);
    }
  }
});

test('圧送: 明示の 0 は受け付ける', () => {
  const result = horizontalEquivalent({ horizDist: '60', vertRise: '0', bendCount: '0', hoseCount: '0' });
  assert.equal(result.total, 60);
  assert.equal(result.withinLimit, true);
});

test('ガス圧接: 径が違うときは、どちらの欄に入れても細い方の径で基準を出す', () => {
  const thinFirst = judgeGasWeld({ diameter: '22', otherDiameter: '25', measured }).rows;
  const thickFirst = judgeGasWeld({ diameter: '25', otherDiameter: '22', measured }).rows;
  assert.deepEqual(thickFirst, thinFirst);
  assert.equal(thickFirst.find((r) => r.key === 'bulgeDiameter').criterion, '30.8 mm 以上');
});
