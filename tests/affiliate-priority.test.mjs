import assert from 'node:assert/strict';
import test from 'node:test';
import { articleCard, chooseArticle, rankArticles } from '../scripts/lib/affiliate-priority.mjs';
import { priorityFor } from '../scripts/lib/backlog-priority.mjs';
import { buildCard, insertCard } from '../scripts/ops/todo-add.mjs';
import { parseBacklog } from '../scripts/lib/backlog-lib.mjs';

const today = '2026-12-18';
const period = { startDate: '2026-11-20', endDate: '2026-12-17' };
const page = { article: true, path: '/guide/a', career: true, modified: '2026-08-01',
  sessions: 50, impressions: 80, clicks: 0 };
const a8 = { available: true, collected: today };
const rank = (pages, opts = {}) => rankArticles({ pages, period, complete: true, a8, ...opts }, today).ranked;
const second = { ...page, path: '/guide/b', impressions: 150 };
const blank = '## 🟡 中\n';
const pick = (current = blank, history = '', pages = [page, second]) =>
  chooseArticle(rank(pages), current, history, today, period);

test('直近の28日を検査。部分・古い・未来・空の集計は止める', () => {
  for (const opts of [{ complete: false }, { period: undefined }, { period: { ...period, startDate: today } },
    { period: { startDate: '2026-11-01', endDate: '2026-11-28' } },
    { period: { startDate: '2026-11-21', endDate: today } }]) assert.throws(() => rank([page], opts));
  assert.throws(() => rank([]));
});

test('少数・未観測・非記事は除外。表示ゼロとクリックゼロを区別し既存の採点と一致', () => {
  const zero = { ...second, impressions: 0 };
  const rows = rank([page, zero, { ...page, impressions: 79 }, { ...page, clicks: null },
    { ...page, impressions: null }, { ...page, article: false }, { ...page, career: false }]);
  assert.deepEqual(rows.map(r => r.kind), ['exposure', 'interest']);
  const card = articleCard(rows[0], today, period);
  const text = insertCard(blank, '🟡', buildCard({ ...card, today, id: 'DN-0099' }));
  const [created] = parseBacklog(text);
  assert.equal(priorityFor(created).score, rows[0].score);
  assert.equal(created.domain, 'アフィリエイト');
  assert.equal(pick(text), null);
});

test('確定・保留を不振にしない。未帰属は照合に限り、A8が不完全なら成果判断を保留', () => {
  const clicked = { ...page, clicks: 6, a8Clicks: 6 };
  const cancelled = { ...second, clicks: 5, sale: { count: 1, approved: 0, cancelled: 1 } };
  assert.deepEqual(rank([clicked, cancelled], { unknown: { count: 1 } }).map(r => r.kind), ['attribution', 'cancelled']);
  for (const issue of [{ failed: true }, { partial: true }, { provisional: true }, { available: false },
    { collected: period.endDate }]) assert.deepEqual(rank([clicked, cancelled], { unknown: { count: 1 }, a8: { ...a8, ...issue } }), []);
  for (const approved of [0, 1]) assert.deepEqual(rank([{ ...clicked, sale: { count: 1, approved, cancelled: 0 } }]), []);
});

test('比較の母数が十分な一般記事の低CTRも拾う', () => {
  const base = { ...page, impressions: 1000, clicks: 20, sale: { approved: 1, count: 1 } };
  assert.equal(rank([base, { ...second, impressions: 1000, clicks: 1, career: false }])[0].kind, 'ctr');
});

test('直近修正・対応中・完了直後は除く。同点は表示で選び、再実行と滞留を抑止', () => {
  assert.equal(pick().path, second.path);
  assert.equal(pick(blank, '', [page, { ...second, modified: period.startDate }]).path, page.path);
  assert.equal(pick(blank + second.path).path, page.path);
  assert.equal(pick(blank, '+記事別広告点検 2026-12-15 /guide/c'), null);
  assert.equal(pick(blank, '+記事別広告点検 2026-12-01 /guide/b').path, page.path);
  const full = blank + [1, 2, 3].map(n => '### [DN-000' + n + '] 点検\nタグ: [起票:2026-11-01]\n\n記事別広告点検\n').join('');
  assert.equal(pick(full), null);
});

test('似たURLや別階層の記事を誤って除外せず、既存の対象と完了済み履歴は除く', () => {
  assert.equal(pick(blank + '/guide/b-extra').path, second.path);
  assert.equal(pick(blank + '/site/guide/b').path, second.path);
  assert.equal(pick(blank + 'https://example.com/guide/b?src=internal').path, page.path);
  assert.equal(pick(blank, '+  記事別広告点検 2026-12-01 /guide/b').path, page.path);
});

test('もしもや旧クリック、未帰属の証拠がない場合を帰属不良にしない', () => {
  const clicked = { ...page, clicks: 7 };
  assert.deepEqual(rank([clicked], { unknown: {count: 1} }), []);
  assert.deepEqual(rank([{...clicked, a8Clicks: 7}]), []);
  assert.deepEqual(rank([{...clicked, a8Clicks: 7}], {unknown:{count:1}}).map(r => r.kind), ['attribution']);
});

test('確定実績のある低CTR記事は有効な導線を保護する。公開台帳に売上明細を残さない', () => {
  const good = { ...page, impressions: 1000, clicks: 20, sale: { approved: 1, count: 1 } };
  const low = { ...second, impressions: 1000, clicks: 1, sale: { approved: 1, count: 1, yen: 55555 } };
  const [candidate] = rank([good, low]);
  assert.equal(candidate.kind, 'proven');
  assert.equal(candidate.value, 5);
  assert.doesNotMatch(JSON.stringify(articleCard(candidate, today, period)), /55555|確定実績/);
  assert.deepEqual(rank([good, low], { a8: { ...a8, partial: true } }), []);
});
