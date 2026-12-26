import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOPICS, aggregateVolume, cementContent, compressiveStrength, admixtureLitres, fineAggregate, memberMass, roundTo, judgeRounding, judgeValue, parseAnswer, safeDivide } from '../src/lib/calc-steps.mjs';

// 実装の式を使わず、問題の条件から手で計算した答え
const HAND = {
  'mix-cement': [305, 'kg/m³'], // 168÷0.55=305.45
  'mix-volume': [689, 'L'], // 1000−165−101.27−45=688.73
  'mix-fine': [753, 'kg/m³'], // 690×0.42=289.8, ×2.60=753.48
  'unit-strength': [31.8, 'N/mm²'], // 250000÷7853.98=31.83
  'unit-mass': [8.8, 't'], // 6×2.5×0.25×2.35=8.8125
  'unit-admixture': [4.08, 'L'], // 480×0.009=4.32, ÷1.06=4.0755
};
const questions = TOPICS.flatMap((t) => t.questions);
const step = (qid, sid) => questions.find((q) => q.id === qid).steps.find((s) => s.id === sid);

test('2題材×3問。答えと単位が手計算と一致し、その値で数値と丸めの段を通る', () => {
  assert.deepEqual(TOPICS.map((t) => t.questions.length), [3, 3]);
  assert.equal(questions.length, Object.keys(HAND).length);
  for (const q of questions) {
    const [answer, unit] = HAND[q.id];
    assert.equal(q.answer, answer, q.id);
    assert.equal(q.unit, unit, q.id);
    assert.deepEqual(q.steps.map((s) => s.id), ['premise', 'formula', 'value', 'unit', 'rounding']);
    assert.equal(judgeValue(step(q.id, 'value'), String(answer)).ok, true, q.id);
    assert.equal(judgeRounding(step(q.id, 'rounding'), String(answer)).ok, true, q.id);
    for (const s of q.steps.filter((s) => s.kind === 'choice')) {
      assert.equal(s.choices.filter((c) => c.ok).length, 1, `${q.id}.${s.id}`);
      for (const c of s.choices) assert.ok(c.ok || c.why, `${q.id}.${s.id}: 誤答「${c.label}」に理由が無い`);
    }
  }
});

test('全角数字・桁区切りは受け、空欄・式・負値は理由を返す', () => {
  assert.deepEqual(parseAnswer('３０５．４５'), { ok: true, value: 305.45 });
  assert.deepEqual(parseAnswer(' 1,000 '), { ok: true, value: 1000 });
  for (const bad of ['', '　', 'abc', '168/0', '1e3', '-5', '－5', '−0']) assert.equal(parseAnswer(bad).ok, false, bad);
  assert.match(parseAnswer('-305').reason, /負の値/);
  assert.match(judgeValue(step('mix-cement', 'value'), '').why, /入力/);
  assert.equal(judgeValue(step('mix-cement', 'value'), '0').ok, false);
});

test('分母0・負の分母は計算しない', () => {
  assert.equal(safeDivide(1, 0), null);
  assert.equal(cementContent(168, 0), null);
  assert.equal(aggregateVolume(165, 320, 0, 4.5), null);
  assert.equal(compressiveStrength(250, 0), null);
  assert.equal(admixtureLitres(320, 1.5, 0.9, -1), null);
});

test('桁・単位・途中の取り違えは該当の理由を返す', () => {
  assert.match(judgeValue(step('mix-cement', 'value'), '30545').why, /100倍/);
  assert.match(judgeValue(step('unit-strength', 'value'), '0.0318').why, /1000分の1/);
  assert.match(judgeValue(step('unit-mass', 'value'), '8812.5').why, /1000倍/);
  assert.match(judgeValue(step('mix-cement', 'value'), '92.4').why, /掛けています/);
  assert.match(judgeValue(step('unit-admixture', 'value'), '4.32').why, /質量/);
});

test('丸めの境界: 切り捨て・切り上げ・細かすぎる値は通さない', () => {
  assert.match(judgeRounding(step('mix-volume', 'rounding'), '688').why, /切り捨て/);
  assert.match(judgeRounding(step('mix-cement', 'rounding'), '306').why, /切り上げ/);
  assert.match(judgeRounding(step('unit-strength', 'rounding'), '31.83').why, /細かすぎ/);
  assert.equal(judgeRounding(step('unit-strength', 'rounding'), '31.80').ok, true);
  assert.equal(judgeValue(step('mix-cement', 'value'), '305.96').ok, false);
  assert.equal(judgeValue(step('mix-cement', 'value'), '304.96').ok, true);
});

// N2: 問題文の数値（前提）から答えを作り直す。問題文だけ・計算だけを直すと落ちる
const FROM_TEXT = {
  'mix-cement': { fn: ([w, wc]) => cementContent(w, wc), skip: 0, digits: 0 },
  'mix-volume': { fn: ([, w, c, density, air]) => aggregateVolume(w, c, density, air), skip: 1, digits: 0 },
  'mix-fine': { fn: ([v, sa, density]) => fineAggregate(v, sa, density), skip: 0, digits: 0 },
  'unit-strength': { fn: ([d, p]) => compressiveStrength(p, d), skip: 0, digits: 1 },
  'unit-mass': { fn: ([l, h, t, density]) => memberMass(l, h, t, density), skip: 0, digits: 1 },
  'unit-admixture': { fn: ([c, v, pct, density]) => admixtureLitres(c, v, pct, density), skip: 0, digits: 2 },
};
const USED = { 'mix-cement': 2, 'mix-volume': 5, 'mix-fine': 3, 'unit-strength': 2, 'unit-mass': 4, 'unit-admixture': 4 };

test('問題文の前提から答えが出て、前提を変えると答えも変わる', () => {
  for (const q of questions) {
    const { fn, skip, digits } = FROM_TEXT[q.id];
    const given = q.text.match(/\d+(\.\d+)?/g).map(Number).slice(0, USED[q.id]);
    assert.equal(given.length, USED[q.id], q.id);
    assert.equal(roundTo(fn(given), digits), q.answer, q.id);
    assert.match(q.explain, new RegExp(`${q.answer.toLocaleString('en-US', { useGrouping: false }).replace('.', '\\.')} ${q.unit.replace('/', '\\/')}$`), q.id);
    for (let i = skip; i < given.length; i += 1) {
      const changed = given.map((v, j) => (j === i ? v * 1.2 : v));
      assert.notEqual(roundTo(fn(changed), digits), q.answer, `${q.id}: 前提 ${i} を変えても答えが同じ`);
    }
  }
});
