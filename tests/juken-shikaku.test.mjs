import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SECOND_ROUTES, judgeSecond, requirementsOf } from '../src/lib/juken-shikaku.mjs';

const c1 = SECOND_ROUTES['civil-1'].find((r) => r.key === 'c1-1st');

test('DN-1361: 1級一次合格後 1 年・補佐の経験なしでは、どの条件も満たさない', () => {
  const r = judgeSecond(c1, 1, {});
  assert.equal(r.some((c) => c.met), false);
  assert.equal(r.find((c) => c.requires === 'assistant').missing, 'assistant');
});

test('補佐の経験を申告すれば 1 年で満たし、特定実務経験の短縮は申告したときだけ 3 年で満たす', () => {
  assert.equal(judgeSecond(c1, 1, { assistant: true }).find((c) => c.requires === 'assistant').met, true);
  assert.equal(judgeSecond(c1, 3, {}).some((c) => c.met), false);
  assert.equal(judgeSecond(c1, 3, { specific: true }).find((c) => c.requires === 'specific').met, true);
  assert.equal(judgeSecond(c1, 5, {})[0].met, true, '原則の 5 年は申告なしで満たす');
});

test('requirementsOf: 短縮の条件があるルートだけ申告の種類を返す', () => {
  assert.deepEqual(requirementsOf(c1), ['specific', 'assistant']);
  assert.deepEqual(requirementsOf(SECOND_ROUTES['civil-2'][0]), []);
});
