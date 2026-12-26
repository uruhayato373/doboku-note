// 過去問演習の端末内記録・分野別の復習・記述の解説への経路の検査
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import matter from 'gray-matter';
import { REPO_ROOT as ROOT, SITE_CONTENT_ROOT } from '../scripts/lib/repository-paths.mjs';
import { SOURCES, buildDataset } from '../scripts/build/build-quiz-data.mjs';

async function load(rel) {
  const js = buildSync({ entryPoints: [join(ROOT, rel)], bundle: true, write: false, format: 'esm', platform: 'node' }).outputFiles[0].text;
  return import('data:text/javascript,' + encodeURIComponent(js));
}
const fakeStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  const s = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  return { m, get: () => s };
};
const blocked = () => { throw new Error('SecurityError'); };

test('壊れた記録は項目ごとに初期値へ戻す', async () => {
  const s = await load('src/lib/quiz/storage.ts');
  for (const raw of [null, '', '{', '"x"', '{"a":1}', 'null']) assert.deepEqual(s.parseWrongIds(raw), []);
  assert.deepEqual(s.parseWrongIds('["a",1,null,"a","b",""]'), ['a', 'b']);
  for (const raw of [null, '{', '{"answered":5}', '{"answered":"5","correct":1}', '{"answered":1,"correct":2}', '{"answered":-1,"correct":0}']) {
    assert.deepEqual(s.parseTally(raw), { answered: 0, correct: 0 }, String(raw));
  }
  assert.deepEqual(s.parseTally('{"answered":4,"correct":3}'), { answered: 4, correct: 3 });
  for (const raw of [null, 'abc', '-1', '1.5']) assert.equal(s.parseCount(raw), 0);
});

test('完了回数は再訪で引き継ぎ、保存できない環境でも画面の回数から進む', async () => {
  const s = await load('src/lib/quiz/storage.ts');
  const st = fakeStorage();
  const key = s.quizStorageKeys('civil-1').completions;
  assert.equal(s.addCompletion(st.get, key, 0), 1);
  assert.equal(s.addCompletion(st.get, key, 0), 2, '再訪（画面の回数が 0 でも保存値から）');
  assert.equal(s.addCompletion(st.get, key, 0), 3, '2 は一度しか返らない');
  assert.equal(s.addCompletion(blocked, key, 0), 1);
  assert.equal(s.addCompletion(blocked, key, 1), 2);
  assert.equal(s.readStored(blocked, key), null);
  assert.doesNotThrow(() => s.writeStored(blocked, key, '1'));
  assert.doesNotThrow(() => s.clearQuizRecords(blocked, 'civil-1'));
});

test('記録の消去はその試験の記録だけを消す', async () => {
  const s = await load('src/lib/quiz/storage.ts');
  const st = fakeStorage({ 'dnq:civil-1:wrong': '["a"]', 'dnq:civil-1:tally': '{}', 'dnq:civil-1:completions': '2', 'dnq:pe-first-stage:wrong': '["b"]' });
  s.clearQuizRecords(st.get, 'civil-1');
  assert.deepEqual([...st.m.keys()], ['dnq:pe-first-stage:wrong']);
});

test('Web 演習の全問題の ID から分野が決まる', async () => {
  const f = await load('src/lib/quiz/fields.ts');
  for (const exam of ['civil-1', 'pe-first-stage']) {
    const ds = buildDataset(SOURCES.find((x) => x.exam === exam));
    assert.ok(ds.questions.length > 1000, `${exam}: ${ds.questions.length} 問`);
    const ids = ds.questions.map((q) => q.id);
    assert.deepEqual(ids.filter((id) => !f.fieldKeyOfId(exam, id)), []);
    assert.equal(f.countByField(exam, ids).reduce((n, x) => n + x.count, 0), ids.length, `${exam}: 分野の定義に無いキーがある`);
  }
  assert.deepEqual(
    f.countByField('pe-first-stage', ['r07-basic-ⅰ-3-1', 'r07-aptitude-ⅱ-1', 'r06-basic-ⅰ-3-2', 'unknown']).map((x) => [x.key, x.count]),
    [['basic-3', 2], ['aptitude', 1]],
  );
});

test('記述の解説は公開中の記事を指し、部門で切り替わる', async () => {
  const { writtenGuidesFor } = await load('src/lib/quiz/written-guides.ts');
  const all = [...writtenGuidesFor('civil-1', null), ...writtenGuidesFor('pe-first-stage', 'construction'), ...writtenGuidesFor('pe-first-stage', 'water-supply')];
  assert.equal(all.length, 6);
  for (const { href } of all) {
    const [, , category, ...rest] = href.split('/');
    const file = join(SITE_CONTENT_ROOT, category, rest.join('-'), 'article.mdx');
    const alt = join(SITE_CONTENT_ROOT, category, rest.at(-1), 'article.mdx');
    const path = existsSync(file) ? file : alt;
    assert.ok(existsSync(path), href);
    assert.equal(matter(readFileSync(path, 'utf8')).data.published, true, href);
  }
  assert.deepEqual(writtenGuidesFor('cem', null), []);
});
