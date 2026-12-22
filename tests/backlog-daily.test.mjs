import './lib/isolate-git-env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dailyPlan } from '../scripts/lib/backlog-daily.mjs';
import { checkDate } from '../scripts/lib/backlog-lanes.mjs';
import { otherOwners } from '../scripts/lib/backlog-transaction.mjs';
import { CLAIMS_PATH } from '../scripts/lib/todo-lifecycle.mjs';

const TODAY = '2026-12-31';
const card = (n, tags = '', { tier = 'mid', kind = '改善', title = '作業' + n } = {}) => ({ tier, text:
  `### [DN-${String(n).padStart(4, '0')}] ${title}\nタグ: [領域:管理] [種類:${kind}] [起票:2026-12-20]${tags || ' [時期:2026-12]'}\n\n完了条件: 記録する\n` });
const ledger = (...cards) => [['high', '🔴'], ['mid', '🟡'], ['low', '🟢'], ['hold', '🟣']]
  .map(([tier, mark]) => `## ${mark} ${tier}\n\n` + cards.filter(c => c.tier === tier).map(c => c.text).join('\n')).join('\n');
const quiet = { id: 'EXP-900', title: '観測中', status: 'running', started_at: '2026-12-30', next_check_date: '2027-01-30', baseline: { v: 1 }, history: [{ date: '2026-12-30' }] };
const plan = (cards, extra = {}) => dailyPlan({ text: ledger(...cards), entries: [], experiments: [quiet], today: TODAY, sold: new Set(), limit: 2, ...extra });
const ids = rows => rows.map(r => r.id);
const all = p => ids([...p.run, ...p.next]);

test('緊急不具合、期限、再開確認、効果判定、通常の順に並ぶ', () => {
  const p = plan([
    card(1), card(2, ' [時期:2026-12] [期日:2027-01-07]'), card(3, '', { tier: 'high', kind: '不具合' }),
    card(4, ' [時期:2026-12] [待ち:観測] [再開:集計がそろったとき（確認 2026-12-31）]'),
  ], { entries: [{ id: 'DN-0090', at: '2026-12-01', outcome: 'done', task: '済み', effectDue: '2026-12-31' }] });
  assert.deepEqual(all(p), ['DN-0003', 'DN-0002', 'DN-0004', 'DN-0090', 'DN-0001']);
  assert.deepEqual(ids(p.run), ['DN-0003', 'DN-0002']);
  for (const r of [...p.run, ...p.next]) for (const k of ['owner', 'where', 'next', 'stop']) assert.ok(r[k], r.id + ' ' + k);
});

test('期限は当日から7日先までと超過を含み、8日先は通常に残る', () => {
  const due = d => plan([card(1, ` [時期:2026-12] [期日:${d}]`)]).run[0].lane;
  assert.deepEqual(['2026-12-30', TODAY, '2027-01-07', '2027-01-08'].map(due), ['期限', '期限', '期限', '通常']);
});

test('確認日の前と、承認・ログイン・外部作業の待ちは実行枠に入れない', () => {
  const wait = (n, kind, date) => card(n, ` [時期:2026-12] [待ち:${kind}] [再開:条件（確認 ${date}）]`);
  const p = plan([wait(1, '観測', '2027-01-01'), wait(2, '承認', TODAY), wait(3, 'ログイン', TODAY), wait(4, '外部作業', TODAY),
    card(5, ' [時期:2026-12] [待ち:観測] [再開:いつか]')]);
  assert.deepEqual(all(p), []);
  assert.deepEqual(ids(p.operator), ['DN-0002', 'DN-0003', 'DN-0004']);
  assert.deepEqual(ids(p.nextChecks), ['DN-0001']);
  assert.deepEqual(ids(p.undated), ['DN-0005']);
});

test('確認日は期日、確認の日付、最初の日付の順に採る', () => {
  assert.equal(checkDate({ due: '2027-01-01', resume: '（確認 2027-02-01）' }), '2027-01-01');
  assert.equal(checkDate({ due: null, resume: '2027-01-08の発表後（確認 2027-02-01）' }), '2027-02-01');
  assert.equal(checkDate({ due: null, resume: '2027-01-08の発表後' }), '2027-01-08');
  assert.equal(checkDate({ due: null, resume: '運営者の判断後' }), null);
});

test('同じ日に記録した件と、別の作業ツリーで担当中の件は選び直さない', () => {
  const cards = [card(1), card(2), card(3)];
  const p = plan(cards, { entries: [{ id: 'DN-0001', at: TODAY, outcome: 'observed', task: 'x' }],
    claimed: [{ id: 'DN-0002', owner: 'claude', root: '/x', session: 's' }] });
  assert.deepEqual(all(p), ['DN-0003']);
  assert.deepEqual(p.handled, ['DN-0001']);
  assert.equal(p.capacity, 2);
  assert.deepEqual(all(plan(cards, { entries: [{ id: 'DN-0001', at: '2026-12-30', outcome: 'observed', task: 'x' }] })), ['DN-0001', 'DN-0002', 'DN-0003']);
});

test('確認したのに日付を直していない待ちは、毎日の枠をふさがない', () => {
  const cards = [card(1, ' [時期:2026-12] [待ち:観測] [再開:条件（確認 2026-12-30）]'), card(2)];
  const seen = at => plan(cards, { entries: [{ id: 'DN-0001', at, outcome: 'observed', task: 'x' }] });
  assert.deepEqual(ids(seen('2026-12-30').stalled), ['DN-0001']);
  assert.deepEqual(all(seen('2026-12-30')), ['DN-0002']);
  assert.deepEqual(all(seen('2026-12-28')), ['DN-0001', 'DN-0002']);
});

test('効果判定は、期日に達した未判定だけを出し、判定済みは出さない', () => {
  const done = { id: 'DN-0090', at: '2026-12-01', outcome: 'done', task: '済み', effectDue: TODAY };
  assert.deepEqual(all(plan([card(1)], { entries: [done] })), ['DN-0090', 'DN-0001']);
  assert.deepEqual(all(plan([card(1)], { entries: [{ ...done, effectDue: '2027-01-01' }] })), ['DN-0001']);
  assert.deepEqual(all(plan([card(1)], { entries: [done, { id: 'DN-0090', at: '2026-12-31', outcome: 'reviewed', task: '済み' }] })), ['DN-0001']);
});

test('実験は、読めば進むものと運営者の判断が要るものを分ける', () => {
  const due = { ...quiet, id: 'EXP-901', next_check_date: TODAY };
  const ask = { ...due, id: 'EXP-902', pending_user_actions: [{ action: '閉じるか決める' }] };
  const p = plan([card(1)], { experiments: [quiet, due, ask, { ...due, id: 'EXP-903', history: [{ date: TODAY }] }] });
  assert.deepEqual(all(p), ['EXP-901', 'DN-0001']);
  assert.deepEqual(ids(p.operator), ['EXP-902']);
  assert.match(p.operator[0].next, /閉じるか決める/);
});

test('進行中が上限なら着手させず、候補だけを見せる', () => {
  const claimed = [7, 8, 9].map(n => ({ id: 'DN-000' + n, owner: 'codex', root: '/x', session: 's' }));
  const p = plan([card(1)], { claimed });
  assert.equal(p.capacity, 0);
  assert.deepEqual(p.run, []);
  assert.deepEqual(ids(p.next), ['DN-0001']);
});

test('着手月は月替わりで切り替わる', () => {
  const cards = [card(1, ' [時期:2027-01]')];
  assert.deepEqual(all(plan(cards)), []);
  assert.deepEqual(all(plan(cards, { today: '2027-01-01' })), ['DN-0001']);
});

test('台帳が空なら選定なしでなく検査不成立にする', () => {
  assert.throws(() => plan([]), /台帳を取得できません/);
  assert.throws(() => plan([card(1)], { experiments: [] }), /実験台帳/);
});

test('別の作業ツリーの担当は、台帳の実体と合うものだけを数える', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'owners-'));
  try {
    const put = (root, claims) => { const p = join(tmp, root, CLAIMS_PATH); mkdirSync(join(p, '..'), { recursive: true }); writeFileSync(p, JSON.stringify({ claims })); };
    const row = (root, id) => ({ root: join(tmp, root), id, owner: 'claude', session: 's' });
    put('a', [row('a', 'DN-0001')]); put('b', []); put('me', [row('me', 'DN-0003')]);
    writeFileSync(join(tmp, 'dn-backlog-owners.json'), JSON.stringify([row('a', 'DN-0001'), row('b', 'DN-0002'), row('gone', 'DN-0004'), row('me', 'DN-0003')]));
    assert.deepEqual(ids(otherOwners(join(tmp, 'me'), tmp)), ['DN-0001']);
    assert.deepEqual(otherOwners('/x', join(tmp, 'none')), []);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
