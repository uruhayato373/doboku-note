import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { COURSES, diagnose } from '../src/lib/readiness.mjs';

const allCorrect = (c) => Object.fromEntries(COURSES[c].units.map((u) => [u.id, u.answer]));
const allIds = (c) => COURSES[c].units.map((u) => u.id);

for (const c of Object.keys(COURSES)) {
  const [first, second] = COURSES[c].units;
  test(`${c}: 初学・既習・一部未回答・全問正解`, () => {
    assert.equal(diagnose(c, {}).next.id, first.id);
    assert.equal(diagnose(c, { learned: allIds(c), answers: allCorrect(c) }).next.id, 'writing');
    assert.equal(diagnose(c, { learned: allIds(c), answers: allCorrect(c), written: true }).next.id, 'practice');
    const partial = allCorrect(c);
    delete partial[second.id];
    const r = diagnose(c, { learned: allIds(c), answers: partial });
    assert.equal(r.next.id, second.id);
    assert.match(r.reason, /未回答/);
    assert.equal(diagnose(c, { answers: allCorrect(c) }).next.id, first.id);
  });
}

test('例題の答えの番号は選択肢の中にあり、行き先の記事がある', () => {
  for (const course of Object.values(COURSES)) {
    for (const u of course.units) assert.ok(u.choices[u.answer], u.id);
    for (const step of [...course.units, course.writing]) {
      const [, , qualification, ...rest] = step.href.split('/');
      // URL の区分と記事のフォルダ名の対応は資格で違うので、どれかに在ることを見る
      const names = [rest.join('-'), rest.at(-1)];
      assert.ok(names.some((name) => existsSync(`content/site/${qualification}/${name}/article.mdx`)), step.href);
    }
  }
});
