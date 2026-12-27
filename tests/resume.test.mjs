// 「前回の続き」（DN-1563 E2）。守りたい事故: 別の資格・別の問題・外のサイトを開く／壊れた記録で画面が止まる／演習の記録まで消す。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './lib/load-ts.mjs';

const store = await loadTsModule('src/lib/resume/store.ts');
const { resumeTarget } = await loadTsModule('src/lib/resume/target.ts');
const { RESUME_KEY, RESUME_OFF_KEY, RESUME_DAYS, readResume, saveResume, removeResume, clearResume, setResumeEnabled, resumeEnabled } = store;

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 27);
const memory = (init = {}) => {
  const map = new Map(Object.entries(init));
  const api = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, String(v)), removeItem: (k) => void map.delete(k) };
  return { map, open: () => api };
};
const entry = (over = {}) => ({ c: 'civil-construction-1', s: 'civil-construction-1-primary-r07-a', h: '問題-no12', r: 'abc', t: NOW, ...over });
const index = {
  label: '1級土木施工管理技士',
  docs: {
    'civil-construction-1-primary-r07-a': { p: '/exam/civil-construction-1/primary/r07-a', t: '令和7年度 問題A', r: 'abc', q: { '問題-no12': '問12', '問題-no66': '問66' }, n: ['/exam/civil-construction-1/primary/r07-b', '令和7年度 問題B'] },
    'civil-construction-1-guide-x': { p: '/exam/civil-construction-1/guide/x', t: '勉強方法', r: 'zz' },
    'civil-construction-1-bad': { p: 'https://example.com/', t: '外', r: 'a' },
  },
};

test('学習 → 離脱 → 再訪で同じ問題へ戻る', () => {
  const s = memory();
  assert.equal(saveResume(s.open, entry(), NOW), true);
  const [saved] = readResume(s.open, NOW + DAY);
  const target = resumeTarget(saved, index);
  assert.equal(target.href, '/exam/civil-construction-1/primary/r07-a#問題-no12');
  assert.equal(target.title, '令和7年度 問題A 問12');
  assert.equal(target.qualification, '1級土木施工管理技士');
});

test('残すのは記事と見出しの ID・版・時刻だけ（題名・URL・答案・検索語を入れても捨てる）', () => {
  const s = memory();
  saveResume(s.open, { ...entry(), title: '題', url: 'https://x', answer: '答案', query: '検索' }, NOW);
  assert.deepEqual(Object.keys(JSON.parse(s.map.get(RESUME_KEY))[0]).sort(), ['c', 'h', 'r', 's', 't']);
});

test('資格を分ける: 1級の記録に2級の記事は入らず、1級の一覧で2級の記録は開かない', () => {
  const s = memory();
  assert.equal(saveResume(s.open, entry({ s: 'civil-construction-2-primary-r07-kouki' }), NOW), false);
  saveResume(s.open, entry({ c: 'civil-construction-2', s: 'civil-construction-2-primary-r07-kouki' }), NOW);
  assert.equal(resumeTarget(readResume(s.open, NOW)[0], index), null);
});

test('最後の問題まで進んだら次の1件、版が変わったら記事の最初、無くなった記事は開かない', () => {
  const done = resumeTarget(entry({ h: '問題-no66', d: 1 }), index);
  assert.equal(done.href, '/exam/civil-construction-1/primary/r07-b');
  assert.equal(done.done, true);
  const changed = resumeTarget(entry({ r: 'old' }), index);
  assert.equal(changed.href, '/exam/civil-construction-1/primary/r07-a');
  assert.equal(changed.action, '最初から開く');
  assert.equal(resumeTarget(entry({ h: '問題-no99' }), index).href, '/exam/civil-construction-1/primary/r07-a');
  assert.equal(resumeTarget(entry({ s: 'civil-construction-1-gone' }), index), null);
  assert.equal(resumeTarget(entry({ s: 'constructor' }), index), null);
});

test('外のサイト・試験の外の URL は行き先にしない', () => {
  assert.equal(resumeTarget(entry({ s: 'civil-construction-1-bad' }), index), null);
});

test('期限切れ・未来の時刻・壊れた値は無いものとして扱い、読み込みは止まらない', () => {
  const rows = [entry({ t: NOW - (RESUME_DAYS + 1) * DAY }), entry({ t: NOW + 2 * DAY }), entry({ t: 'x' }), entry({ s: '../etc' }), entry({ s: 'https://evil' }), null, 3, [], entry({ s: 'civil-construction-1-guide-x', h: '<img>' })];
  const s = memory({ [RESUME_KEY]: JSON.stringify(rows) });
  const got = readResume(s.open, NOW);
  assert.deepEqual(got, [{ c: 'civil-construction-1', s: 'civil-construction-1-guide-x', r: 'abc', t: NOW }]);
  for (const broken of ['{', '"a"', '{"a":1}', 'null', '']) assert.deepEqual(readResume(memory({ [RESUME_KEY]: broken }).open, NOW), []);
});

test('件数の上限と、別のタブの記録を消さないこと', () => {
  const s = memory();
  for (let i = 0; i < 25; i += 1) saveResume(s.open, entry({ s: `civil-construction-1-a${i}`, t: NOW + i }), NOW + i);
  assert.equal(readResume(s.open, NOW + 100).length, 20);
  assert.equal(readResume(s.open, NOW + 100)[0].s, `civil-construction-1-a24`);
  const two = memory();
  saveResume(two.open, entry({ s: 'civil-construction-1-tab1' }), NOW);
  saveResume(two.open, entry({ s: 'civil-construction-1-tab2', t: NOW + 1 }), NOW + 1);
  assert.deepEqual(readResume(two.open, NOW + 1).map((e) => e.s), ['civil-construction-1-tab2', 'civil-construction-1-tab1']);
});

test('消す・止める: 演習の記録は残り、止めている間は保存も表示もしない', () => {
  const s = memory({ 'dnq:civil-1:wrong': '["q"]' });
  saveResume(s.open, entry(), NOW);
  s.map.set('dnq:civil-1:quick', '{"ids":["q"],"answers":{}}');
  clearResume(s.open, ['civil-1']);
  assert.deepEqual([...s.map.keys()], ['dnq:civil-1:wrong']);
  saveResume(s.open, entry(), NOW);
  assert.equal(setResumeEnabled(s.open, false), true);
  assert.equal(s.map.has(RESUME_KEY), false);
  assert.equal(saveResume(s.open, entry(), NOW), false);
  assert.equal(resumeEnabled(s.open), false);
  setResumeEnabled(s.open, true);
  assert.equal(s.map.has(RESUME_OFF_KEY), false);
  assert.equal(saveResume(s.open, entry(), NOW), true);
  removeResume(s.open, entry().s);
  assert.equal(s.map.has(RESUME_KEY), false);
});

test('保存を拒否する端末・容量切れでも例外を出さない', () => {
  const denied = () => { throw new Error('SecurityError'); };
  const full = () => ({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => { throw new Error('x'); } });
  for (const open of [denied, full]) {
    assert.deepEqual(readResume(open, NOW), []);
    assert.equal(saveResume(open, entry(), NOW), false);
    assert.equal(setResumeEnabled(open, false), false);
    assert.doesNotThrow(() => { clearResume(open); removeResume(open, 'x'); });
  }
});
