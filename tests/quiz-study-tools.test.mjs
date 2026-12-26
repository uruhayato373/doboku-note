// 過去問演習の 3 問・復習の予定・書き出しと復元・練習用紙の計算の境界値
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSync } from 'esbuild';
import { REPO_ROOT as ROOT, SITE_CONTENT_ROOT } from '../scripts/lib/repository-paths.mjs';
import { SOURCES, buildDataset } from '../scripts/build/build-quiz-data.mjs';
import { generateHeadingId } from '../src/lib/heading-id.mjs';

async function load(name) {
  const js = buildSync({ entryPoints: [join(ROOT, `src/lib/quiz/${name}.ts`)], bundle: true, write: false, format: 'esm', platform: 'node' }).outputFiles[0].text;
  return import('data:text/javascript,' + encodeURIComponent(js));
}
const fakeStorage = (init = {}, failOn = null) => {
  const m = new Map(Object.entries(init));
  const s = {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => { if (failOn?.(k, v)) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
    removeItem: (k) => m.delete(k),
  };
  return { m, get: () => s };
};
const blocked = () => { throw new Error('SecurityError'); };
const datasets = Object.fromEntries(['civil-1', 'pe-first-stage'].map((exam) => [exam, buildDataset(SOURCES.find((x) => x.exam === exam))]));
const PE_SPECIALTIES = ['construction', 'water-supply'];

test('3 問の組は同じ設定なら同じで、データの並び順に左右されず、部門・分野をまたがない', async () => {
  const s = await load('select');
  const all = datasets['pe-first-stage'].questions;
  const scope = { exam: 'pe-first-stage', field: null, specialty: 'construction', specialtySubjects: PE_SPECIALTIES };
  const first = s.quickSet(all, scope, 1);
  assert.equal(first.length, 3);
  assert.equal(new Set(first).size, 3);
  assert.deepEqual(s.quickSet([...all].reverse(), scope, 1), first);
  assert.notDeepEqual(s.quickSet(all, scope, 2), first);
  const scoped = all.filter((q) => s.inQuizScope(q, scope));
  assert.ok(scoped.length > 1000);
  assert.ok(!scoped.some((q) => q.subject === 'water-supply' || q.correct == null));
  const basic = s.quickSet(all, { ...scope, field: 'basic-3' }, 1);
  assert.ok(basic.every((id) => id.includes('-basic-ⅰ-3-')), basic.join());
  const civil = s.quickSet(datasets['civil-1'].questions, { exam: 'civil-1', field: 'b', specialty: null, specialtySubjects: [] }, 1);
  assert.ok(civil.every((id) => /^[hr]\d{2}-b-\d+$/.test(id)), civil.join());
});

test('問題不足・0 件は少ないまま返し、前回の間違いは新しい順', async () => {
  const s = await load('select');
  const q = (id, correct = 1) => ({ id, correct });
  const scope = { exam: 'civil-1', field: 'a', specialty: null, specialtySubjects: [] };
  assert.equal(s.quickSet([q('r07-a-1'), q('r07-a-2')], scope, 1).length, 2);
  assert.deepEqual(s.quickSet([q('r07-b-1'), q('r07-a-9', null)], scope, 1), []);
  const pool = [1, 2, 3, 4, 5].map((n) => q(`r07-a-${n}`));
  assert.deepEqual(s.retrySet(pool, ['r07-a-1', 'gone', 'r07-a-2', 'r07-a-3', 'r07-a-4'], scope), ['r07-a-4', 'r07-a-3', 'r07-a-2']);
  assert.deepEqual(s.retrySet(pool, [], scope), []);
});

test('中断した組は壊れた値を捨て、消えた問題を外す', async () => {
  const s = await load('select');
  for (const raw of [null, 'null', '{', '{"ids":[]}', '{"ids":"a"}']) assert.equal(s.parseSession(raw), null, String(raw));
  const session = s.parseSession('{"ids":["a","b","b",3],"answers":{"a":2,"b":"x","z":1}}');
  assert.deepEqual(session, { ids: ['a', 'b'], answers: { a: 2 } });
  assert.deepEqual(s.restoreSession(session, new Set(['b'])), { ids: ['b'], answers: { a: 2 } });
  assert.equal(s.restoreSession(session, new Set()), null);
});

test('期日の判定は月またぎ・うるう日・超過を日数で出す', async () => {
  const r = await load('review');
  assert.equal(r.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(r.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(r.addDays('2026-12-26', 7), '2027-01-02');
  assert.deepEqual(r.dueState('2026-12-26', '2026-12-26'), { kind: 'today', days: 0 });
  assert.deepEqual(r.dueState('2026-12-26', '2026-12-27'), { kind: 'overdue', days: 1 });
  assert.deepEqual(r.dueState('2027-01-02', '2026-12-26'), { kind: 'upcoming', days: 7 });
  assert.deepEqual(r.dueState(null, '2026-12-26'), { kind: 'none', days: 0 });
  assert.equal(r.isDay('2026-02-29'), false);
  assert.equal(r.deviceToday(new Date(2026, 11, 26, 23, 59)), '2026-12-26');
  assert.equal(r.deviceToday(new Date(2026, 11, 27, 0, 0)), '2026-12-27');
});

test('印は任意で付け外しでき、過去の間違いの自信度は不明のまま', async () => {
  const r = await load('review');
  const today = '2026-12-26';
  let entries = r.markEntry([], 'a', { confidence: 'unsure' }, today);
  entries = r.markEntry(entries, 'a', { due: '2026-12-27' }, today);
  assert.deepEqual(entries, [{ id: 'a', confidence: 'unsure', due: '2026-12-27', at: today }]);
  assert.deepEqual(r.markEntry(entries, 'a', { confidence: null, due: null }, today), []);
  assert.equal(r.afterAnswer(entries, 'a', today).length, 1, '先の日の予定は残す');
  assert.equal(r.afterAnswer(entries, 'a', '2026-12-27').length, 0, '期日が来たら外す');
  const list = r.reviewList([...entries, { id: 'o', confidence: null, due: '2026-12-20', at: today }], ['old', 'a'], today);
  assert.deepEqual(list.map((i) => [i.id, i.state.kind, i.confidence]), [['o', 'overdue', null], ['old', 'none', null], ['a', 'upcoming', 'unsure']]);
  assert.deepEqual(r.parseReview('[{"id":"a","confidence":"x","due":null,"at":"2026-12-26"},null,{"id":"b","confidence":null,"due":"2026-13-01","at":"2026-12-26"}]'), []);
});

const sample = () => ({ wrong: ['r07-a-1'], tally: { answered: 4, correct: 3 }, completions: 1, review: [{ id: 'r07-a-2', confidence: 'sure', due: '2026-12-27', at: '2026-12-26' }] });
const known = new Set(['r07-a-1', 'r07-a-2', 'r07-a-3']);

test('書き出しは往復でき、ID と進み具合だけを持つ', async () => {
  const b = await load('backup');
  const text = b.createBackup('civil-1', sample(), '2026-12-26');
  assert.deepEqual(Object.keys(JSON.parse(text)), ['format', 'version', 'exam', 'savedOn', 'records']);
  assert.deepEqual(Object.keys(JSON.parse(text).records), ['wrong', 'tally', 'completions', 'review']);
  assert.deepEqual(b.parseBackup(text, 'civil-1', known), { ok: true, records: sample(), retired: 0 });
});

test('壊れた・未知の版・別の試験・重複・上限超過は断り、廃問は外して数える', async () => {
  const b = await load('backup');
  const base = JSON.parse(b.createBackup('civil-1', sample(), '2026-12-26'));
  const bad = (mutate) => {
    const file = JSON.parse(JSON.stringify(base));
    mutate(file);
    return b.parseBackup(JSON.stringify(file), 'civil-1', known);
  };
  assert.equal(b.parseBackup('{', 'civil-1', known).ok, false);
  assert.equal(b.parseBackup('[]', 'civil-1', known).ok, false);
  for (const mutate of [
    (f) => { f.version = 2; },
    (f) => { f.format = 'other'; },
    (f) => { f.exam = 'pe-first-stage'; },
    (f) => { delete f.records.wrong; },
    (f) => { f.records.wrong = [1]; },
    (f) => { f.records.wrong = ['r07-a-1', 'r07-a-1']; },
    (f) => { f.records.review.push(f.records.review[0]); },
    (f) => { f.records.review[0].due = '明日'; },
    (f) => { f.records.tally = { answered: 1, correct: 2 }; },
    (f) => { f.records.completions = -1; },
    (f) => { f.records.wrong = Array.from({ length: b.BACKUP_MAX_ITEMS + 1 }, (_, i) => `x${i}`); },
  ]) assert.equal(bad(mutate).ok, false, mutate.toString());
  assert.equal(b.parseBackup(' '.repeat(b.BACKUP_MAX_BYTES + 1), 'civil-1', known).ok, false);
  const retired = bad((f) => { f.records.wrong.push('gone'); });
  assert.deepEqual([retired.ok, retired.retired, retired.records.wrong], [true, 1, ['r07-a-1']]);
});

test('足すは合わせて多い方。書けない端末では元の記録に戻す', async () => {
  const b = await load('backup');
  const current = sample();
  const incoming = { wrong: ['r07-a-3', 'r07-a-1'], tally: { answered: 2, correct: 2 }, completions: 5, review: [{ id: 'r07-a-2', confidence: 'unsure', due: null, at: '2026-12-27' }] };
  assert.deepEqual(b.mergeRecords(current, incoming), { wrong: ['r07-a-1', 'r07-a-3'], tally: current.tally, completions: 5, review: incoming.review });
  assert.deepEqual(b.mergeRecords(current, current), current, '自分の書き出しを戻しても増えない');
  assert.deepEqual(current, sample(), '比較だけ（やめる）では変えない');

  const init = { 'dnq:civil-1:wrong': '["keep"]', 'dnq:civil-1:tally': '{"answered":1,"correct":1}' };
  const st = fakeStorage(init, (k, v) => k.endsWith(':completions') && v === '5');
  assert.equal(b.writeRecords(st.get, 'civil-1', incoming), false);
  assert.deepEqual(Object.fromEntries(st.m), init);
  assert.equal(b.writeRecords(blocked, 'civil-1', incoming), false);
  const ok = fakeStorage();
  assert.equal(b.writeRecords(ok.get, 'civil-1', incoming), true);
  assert.deepEqual(b.readRecords(ok.get, 'civil-1'), incoming);
});

test('記録の消去は中断した組と復習の予定も消す', async () => {
  const s = await load('storage');
  const st = fakeStorage({ 'dnq:civil-1:quick': '{}', 'dnq:civil-1:review': '[]', 'dnq:pe-first-stage:review': '[]' });
  s.clearQuizRecords(st.get, 'civil-1');
  assert.deepEqual([...st.m.keys()], ['dnq:pe-first-stage:review']);
  assert.equal(s.canStore(blocked), false);
  assert.equal(s.canStore(fakeStorage().get), true);
});

test('練習用紙の条件は範囲へ丸め、URL から同じ組を戻せる', async () => {
  const s = await load('sheet');
  assert.equal(s.parseSheetQuery('?n=999').count, s.SHEET_MAX);
  assert.equal(s.parseSheetQuery('?n=0').count, 0);
  assert.equal(s.parseSheetQuery('?n=-1').count, 0);
  assert.equal(s.parseSheetQuery('?n=abc&exam=zz&year=<x>&field=q').count, s.SHEET_DEFAULT);
  assert.equal(s.parseSheetQuery('?exam=pe-first-stage&sp=construction&field=water-supply').field, null);
  const c = s.parseSheetQuery('?exam=pe-first-stage&year=r07&sp=water-supply&n=20&set=3');
  assert.deepEqual(s.parseSheetQuery(s.sheetQuery(c)), c);
  const qs = datasets['pe-first-stage'].questions;
  const a = s.buildSheet(qs, c);
  assert.equal(a.ids.length, 20);
  assert.equal(new Set(a.ids).size, 20);
  assert.deepEqual(s.buildSheet([...qs].reverse(), c), a);
  assert.ok(a.ids.every((id) => id.startsWith('r07-') && !id.includes('-construction-')));
  assert.equal(s.buildSheet(qs, { ...c, count: 1 }).ids.length, 1);
  assert.deepEqual(s.buildSheet(qs, { ...c, count: 0 }).ids, []);
  assert.deepEqual(s.buildSheet(qs, { ...c, year: 'h01' }), { matched: 0, ids: [] });
  const few = s.buildSheet(qs, { ...c, field: 'basic-1', count: 50 });
  assert.equal(few.ids.length, few.matched, '条件の問題が件数より少なければ全部');
});

test('全問題の番号と解説ページの見出しが実在する', async () => {
  const { questionRef } = await load('refs');
  const cache = new Map();
  const anchors = (path) => {
    if (!cache.has(path)) {
      const [, , category, , slug] = path.split('/');
      const dir = category === 'pe-first-stage' ? slug : `primary-${slug}`;
      const text = readFileSync(join(SITE_CONTENT_ROOT, category, dir, 'article.mdx'), 'utf8');
      assert.match(text, /^published: true/m, path);
      cache.set(path, new Set([...text.matchAll(/^## (.+?)\r?$/gm)].map((m) => generateHeadingId(m[1]))));
    }
    return cache.get(path);
  };
  let checked = 0;
  for (const [exam, ds] of Object.entries(datasets)) {
    for (const q of ds.questions) {
      const ref = questionRef(exam, q.id);
      assert.ok(ref, q.id);
      const [path, anchor] = ref.path.split('#');
      assert.ok(anchors(path).has(anchor), `${q.id} → ${ref.path}`);
      if (q.articlePath) assert.equal(path, q.articlePath);
      assert.equal(ref.year, q.year);
      checked += 1;
    }
  }
  assert.ok(checked > 3000, `${checked} 問`);
});

test('記事の節から始める論点: 問題は正答つきで実在し、戻り先の見出しと入口の部品が記事にある', async () => {
  const { QUIZ_TOPICS, topicFromSearch } = await load('topics');
  const { extractHeadings } = await import('../src/lib/heading-id.mjs');
  assert.ok(Object.keys(QUIZ_TOPICS).length >= 2);
  for (const [id, topic] of Object.entries(QUIZ_TOPICS)) {
    const source = SOURCES.find((s) => s.exam === topic.exam);
    const byId = new Map(buildDataset(source).questions.map((q) => [q.id, q]));
    assert.ok(topic.ids.length >= 1 && topic.ids.length <= 3 && new Set(topic.ids).size === topic.ids.length, id);
    for (const q of topic.ids) assert.ok(byId.get(q)?.correct != null, `${id}: ${q}`);
    const [path, hash] = topic.back.href.split('#');
    const [, , category, group, slug] = path.split('/');
    const body = readFileSync(join(SITE_CONTENT_ROOT, category, `${group}-${slug}`, 'article.mdx'), 'utf8');
    assert.ok(body.includes(`<TopicQuiz id="${id}" />`), id);
    assert.ok(extractHeadings(body, { minLevel: 2, maxLevel: 3 }).some((h) => h.id === hash), `${id}: 見出しが無い #${hash}`);
    assert.equal(topicFromSearch(`?topic=${id}&utm_source=x`, topic.exam).id, id);
    assert.equal(topicFromSearch(`?topic=${id}`, 'other'), null);
  }
  for (const bad of ['', '?topic=', '?topic=none', '?topic=__proto__', '?topic=toString']) assert.equal(topicFromSearch(bad, 'civil-1'), null);
});
