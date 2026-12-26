import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOPICS, aggregateVolume, cementContent, compressiveStrength, admixtureLitres, fineAggregate, memberMass, compactionPercent, dischargeLowerLimit, dmsToSeconds, heightConstant, horizontalMean, mixMass, zenithAngle, roundTo, judgeRounding, judgeValue, parseAnswer, safeDivide } from '../src/lib/calc-steps.mjs';

// 実装の式を使わず、問題の条件から手で計算した答え
const HAND = {
  'mix-cement': [305, 'kg/m³'], // 168÷0.55=305.45
  'mix-volume': [689, 'L'], // 1000−165−101.27−45=688.73
  'mix-fine': [753, 'kg/m³'], // 690×0.42=289.8, ×2.60=753.48
  'unit-strength': [31.8, 'N/mm²'], // 250000÷7853.98=31.83
  'unit-mass': [8.8, 't'], // 6×2.5×0.25×2.35=8.8125
  'unit-admixture': [4.08, 'L'], // 480×0.009=4.32, ÷1.06=4.0755
  'survey-horizontal': [34, '秒'], // (30+37)÷2=33.5
  'survey-zenith': [31, '秒'], // 176°31′01″÷2=88°15′30.5″
  'survey-constant': [12, '秒'], // 360°00′12″−360°
  'pave-discharge': [140, '℃'], // 165−25
  'pave-compaction': [96.3, '%'], // 2.31÷2.4=96.25%
  'pave-mass': [82.3, 't'], // 35×2.35=82.25
};
const questions = TOPICS.flatMap((t) => t.questions);
const step = (qid, sid) => questions.find((q) => q.id === qid).steps.find((s) => s.id === sid);

test('4題材×3問。答えと単位が手計算と一致し、その値で数値と丸めの段を通る', () => {
  assert.deepEqual(TOPICS.map((t) => t.questions.length), [3, 3, 3, 3]);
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
  // 測量の 3 問は度分秒を秒にして渡す（前提は秒の値）
  'survey-horizontal': { fn: ([a, b, c, d]) => horizontalMean(a, b, c, d) % 60, skip: 0, digits: 0 },
  'survey-zenith': { fn: ([r, l]) => zenithAngle(r, l) % 60, skip: 0, digits: 0 },
  'survey-constant': { fn: ([r, l]) => heightConstant(r, l), skip: 0, digits: 0 },
  // 「土木工事共通仕様書の±25℃」は 2 番目の数値なので、承諾温度だけを使う
  'pave-discharge': { fn: ([t]) => dischargeLowerLimit(t), skip: 0, digits: 0 },
  'pave-compaction': { fn: ([field, base]) => compactionPercent(field, base), skip: 0, digits: 1 },
  'pave-mass': { fn: ([w, l, t, density]) => mixMass(w, l, t, density), skip: 0, digits: 1 },
};
const USED = { 'mix-cement': 2, 'mix-volume': 5, 'mix-fine': 3, 'unit-strength': 2, 'unit-mass': 4, 'unit-admixture': 4, 'survey-horizontal': 4, 'survey-zenith': 2, 'survey-constant': 2, 'pave-discharge': 1, 'pave-compaction': 2, 'pave-mass': 4 };

test('問題文の前提から答えが出て、前提を変えると答えも変わる', () => {
  for (const q of questions) {
    const { fn, skip, digits } = FROM_TEXT[q.id];
    const survey = q.id.startsWith('survey-');
    const numbers = survey
      ? [...q.text.matchAll(/(\d+)°(\d+)′(\d+)″/g)].map((m) => dmsToSeconds(Number(m[1]), Number(m[2]), Number(m[3])))
      : q.text.match(/\d+(\.\d+)?/g).map(Number);
    const given = numbers.slice(0, USED[q.id]);
    assert.equal(given.length, USED[q.id], q.id);
    assert.equal(roundTo(fn(given), digits), q.answer, q.id);
    assert.match(q.explain, new RegExp(`${q.answer.toLocaleString('en-US', { useGrouping: false }).replace('.', '\\.')} ${q.unit.replace('/', '\\/')}$`), q.id);
    for (let i = skip; i < given.length; i += 1) {
      const changed = given.map((v, j) => (j === i ? (survey ? v + 7 : v * 1.2) : v));
      assert.notEqual(roundTo(fn(changed), digits), q.answer, `${q.id}: 前提 ${i} を変えても答えが同じ`);
    }
  }
});

test('測角: 度分秒の範囲。0 と 359°59′59″ は通し、360°・60分・60秒・負値は null', () => {
  assert.equal(dmsToSeconds(0, 0, 0), 0);
  assert.equal(dmsToSeconds(359, 59, 59), 1295999);
  for (const bad of [[360, 0, 0], [0, 60, 0], [0, 0, 60], [-1, 0, 0], [0, 0, -1], [1.5, 0, 0], [0, 0, NaN]]) assert.equal(dmsToSeconds(...bad), null, String(bad));
});

test('水平角の平均: 3 入力と 0° またぎ、範囲外は null', () => {
  const d = dmsToSeconds;
  assert.equal(horizontalMean(d(0, 0, 0), d(90, 0, 10), d(180, 0, 0), d(270, 0, 20)), d(90, 0, 15));
  assert.equal(horizontalMean(d(350, 0, 0), d(20, 0, 0), d(170, 0, 0), d(200, 0, 10)), d(30, 0, 5));
  assert.equal(horizontalMean(d(10, 0, 0), d(70, 30, 30), d(190, 0, 0), d(250, 30, 30)), d(60, 30, 30));
  // 正位は 359°59′58″、反位は 0°00′04″。平均は約180°ではなく 0°00′01″
  assert.equal(horizontalMean(d(0, 0, 2), 0, d(180, 0, 0), d(180, 0, 4)), 1);
  assert.equal(horizontalMean(0, 0, 0, 0), 0);
  for (const bad of [-1, 1296000, NaN, null]) assert.equal(horizontalMean(0, bad, 0, 0), null, String(bad));
});

test('天頂角と高度定数: 3 入力、0°・180° の端、範囲外は null', () => {
  const d = dmsToSeconds;
  assert.equal(zenithAngle(d(65, 41, 50), d(294, 18, 10)), d(65, 41, 50));
  assert.equal(heightConstant(d(65, 41, 50), d(294, 18, 10)), 0);
  assert.equal(zenithAngle(d(47, 26, 40), d(312, 33, 30)), d(47, 26, 35));
  assert.equal(heightConstant(d(47, 26, 40), d(312, 33, 30)), 10);
  assert.equal(zenithAngle(d(90, 0, 0), d(269, 59, 50)), d(90, 0, 5));
  assert.equal(heightConstant(d(90, 0, 0), d(269, 59, 50)), -10);
  assert.equal(zenithAngle(0, 0), d(180, 0, 0));
  assert.equal(zenithAngle(d(10, 0, 0), d(0, 0, 0)), null);
  for (const bad of [-1, 1296000, NaN, null]) {
    assert.equal(zenithAngle(bad, 0), null, String(bad));
    assert.equal(heightConstant(0, bad), null, String(bad));
  }
});

test('舗装: 3 入力と 0・下限・不正値', () => {
  assert.deepEqual([165, 160, 185].map(dischargeLowerLimit), [140, 135, 160]);
  assert.equal(dischargeLowerLimit(25), 0);
  for (const bad of [24, 0, -1, NaN, Infinity]) assert.equal(dischargeLowerLimit(bad), null, String(bad));
  assert.deepEqual([[2.31, 2.4], [2.4, 2.4], [2.208, 2.4]].map(([a, b]) => roundTo(compactionPercent(a, b), 1)), [96.3, 100, 92]);
  assert.equal(compactionPercent(0, 2.4), 0);
  for (const [a, b] of [[2.3, 0], [2.3, -1], [-1, 2.4], [NaN, 2.4]]) assert.equal(compactionPercent(a, b), null, `${a}/${b}`);
  assert.deepEqual([[3.5, 200, 5, 2.35], [4, 100, 4, 2.4], [3, 50, 10, 2.0]].map((a) => roundTo(mixMass(...a), 1)), [82.3, 38.4, 30]);
  assert.equal(mixMass(3.5, 0, 5, 2.35), 0);
  for (const bad of [[-1, 200, 5, 2.35], [3.5, 200, NaN, 2.35], [3.5, 200, 5, Infinity]]) assert.equal(mixMass(...bad), null, String(bad));
});
