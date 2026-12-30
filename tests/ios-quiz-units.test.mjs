import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SOURCES, buildDataset } from '../scripts/build/build-quiz-data.mjs';
import { withUnits } from '../scripts/lib/ios-quiz-units.mjs';

const build = (exam) => withUnits(buildDataset(SOURCES.find((s) => s.exam === exam)));

// 単元の境目は問題番号で決めている。並びが変わった年度で別の単元に入らないことを、単元名が必ず出る問題で確かめる
test('土木の単元の割り当てが、どの年度でも問題文と合う', () => {
  let checked = 0;
  for (const exam of ['civil-1', 'civil-2']) {
    const { dataset, problems } = build(exam);
    assert.deepEqual(problems, []);
    for (const q of dataset.questions) {
      const head = q.body.replace(/\*/g, '').slice(0, 40);
      for (const [re, units] of [[/^トンネルの山岳工法/, ['dam-tunnel']], [/^鉄道（在来線）/, ['railway']], [/^労働基準法/, ['law']], [/^場所打ち(コンクリート)?杭/, ['foundation']], [/^河川護岸/, ['river']], [/ネットワーク式工程表/, ['plan']], [/^港則法/, ['law']], [/^コンクリートの(配合|養生)/, ['concrete-work']]]) {
        // 施工管理の枠（問題B）では、杭やコンクリートの施工が施工計画・品質管理の問題として出る。材料・工法の単元は選択の枠だけで確かめる
        if (!re.test(head) || (['management', 'applied'].includes(q.block) && !units.includes('plan'))) continue;
        checked += 1;
        assert.ok(units.includes(q.subject), `${exam}/${q.id} ${q.subject}: ${head}`);
      }
    }
  }
  assert.ok(checked > 200, `確かめた問題 ${checked}`);
});

test('令和8年度の解答枠が、本番の出題数と合う', () => {
  const count = (exam, year) => {
    const out = {};
    for (const q of build(exam).dataset.questions) if (q.year === year) out[q.block] = (out[q.block] ?? 0) + 1;
    return out;
  };
  assert.deepEqual(count('civil-1', 'r08'), { basics: 5, general: 15, special: 34, law: 12, management: 20, applied: 15 });
  assert.deepEqual(count('civil-2', 'r08z'), { basics: 5, general: 11, special: 20, law: 11, management: 11, applied: 8 });
  assert.deepEqual(count('pe-first-stage', 'r08'), { 'basic-1': 6, 'basic-2': 6, 'basic-3': 6, 'basic-4': 6, 'basic-5': 6, aptitude: 15, construction: 35, 'water-supply': 35 });
  assert.equal(count('cem', 'r08').all, 40);
});

test('表より問題が多い年度は止める', () => {
  const questions = Array.from({ length: 41 }, (_, i) => ({ id: `r09-${String(i + 1).padStart(2, '0')}`, year: 'r09', part: '' }));
  assert.equal(withUnits({ exam: 'cem', questions }).problems.length, 1);
});
