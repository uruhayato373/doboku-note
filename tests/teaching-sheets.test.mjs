import assert from 'node:assert/strict';
import { test } from 'node:test';
import { APPLICATION_LIMIT, EXAMPLE_APPLICATION, REVIEW_SAMPLE, WORK_STEPS, countApplicationChars } from '../src/lib/gyoumu-worksheet.mjs';
import { LESSONS } from '../src/lib/lesson-sheets.mjs';

test('申込書の字数は改行を除き、空白と半角を 1 字で数える', () => {
  assert.equal(countApplicationChars('ab 1\r\nあ\n'), 5);
  assert.ok(countApplicationChars(EXAMPLE_APPLICATION) <= APPLICATION_LIMIT);
  assert.equal(WORK_STEPS.length, 5);
});

const byId = (id) => LESSONS.find((l) => l.id === id);
const addMinutes = (hhmm, min) => {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + min;
  return `${Math.floor(t / 60)}時${String(t % 60).padStart(2, '0')}分`;
};

test('講師用の解答が条件からの計算と一致する', () => {
  const c = byId('concrete-time').questions;
  assert.equal(c[0].a, addMinutes('9:10', 90));
  assert.equal(c[1].a, addMinutes('13:40', 120));
  assert.equal(c[2].a, `打ち終わり${addMinutes('10:00', 120)}、到着${addMinutes('10:00', 90)}`);
  const s = byId('survey-units').questions.map((x) => x.a);
  assert.deepEqual(s, [`${12 + 30 / 60}°`, `${Math.floor((45 * 60 + 40 + 30 * 60 + 35) / 60)}°${(40 + 35) % 60}′`, `${Math.round((0.6 / 20) * 100)}%`, `${2 * 1.5}m`, `${(25 * 40).toLocaleString('en-US')}㎡、${(25 * 40) / 10000}ha`, `${(4 * 500) / 100}m`]);
  const e = byId('embankment-order').questions;
  assert.equal(e[1].a, `${Math.ceil(120 / 30)}層`);
  assert.equal(e[2].a, `${Math.ceil(120 / 20)}層`);
});

test('添削の見本は、直す前・指摘・直した後がそろい、直した後は記入例と食い違わない', () => {
  assert.equal(REVIEW_SAMPLE.length, 3);
  for (const r of REVIEW_SAMPLE) assert.ok(r.part && r.before && r.comment && r.after && r.before !== r.after);
  assert.ok(EXAMPLE_APPLICATION.includes('調査の追加、比較条件の設定、推奨案の選定を行った'));
});

test('N8: 生徒用の紙に出る文（ねらい・前提・問い・確認）に、解答が混ざらない', () => {
  let answers = 0;
  for (const lesson of LESSONS) {
    const student = [lesson.title, lesson.goal, lesson.premise, ...lesson.check, ...lesson.questions.map((x) => x.q)].join('\n');
    for (const { a, why } of lesson.questions) {
      assert.ok(!student.includes(why), `${lesson.id}: 解説が生徒用に出る`);
      // 短い数値の解答は前提の数値と重なるので、8 字以上の解答だけを照合する
      if (a.length >= 8) assert.ok(!student.includes(a), `${lesson.id}: 解答「${a}」が生徒用に出る`);
      answers += 1;
    }
  }
  assert.ok(answers >= 9, String(answers));
});
