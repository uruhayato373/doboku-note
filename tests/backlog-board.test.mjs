import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backlogBoard, closedTasks, historyOf, rankAll } from '../scripts/lib/backlog-board.mjs';
import { operationRequest, operationsFor } from '../scripts/lib/backlog-operations.mjs';
import { parseBacklog } from '../scripts/lib/backlog-lib.mjs';
import { backlogStatus } from '../scripts/lib/backlog-status.mjs';
import { dailyPlan } from '../scripts/lib/backlog-daily.mjs';

const today = '2026-12-18';
const card = (n, tags, body = 'やること') => '### [DN-000' + n + '] 作業' + n + '\nタグ: [領域:管理] [種類:改善] [起票:2026-12-01] ' + tags + '\n\n' + body + '\n';
const text = [
  '## 🔴 高',
  card(1, '[時期:2026-12] [期日:2026-12-10]'),
  card(2, '[時期:2026-12] [進行中]'),
  card(3, '[時期:2026-12] [待ち:観測] [再開:DN-0090 のあとで集計がそろったとき]', '優先見積: 収益4 工数1 見本の確認\n\nEXP-052 を読む。DN-0777 と同じ形'),
  card(4, '[時期:2027-02]'),
  card(5, '[時期:2026-12] [待ち:承認] [再開:運営者が了承したとき（確認 2026-12-30）]'),
  card(6, '[時期:2026-12] [進行中]'),
  card(7, '[時期:2026-12] [進行中]'),
  card(8, '[時期:2026-12]'),
  '## 🟣 判断待ち',
  card(9, '[時期:2026-12]'),
].join('\n');
const entries = [
  { id: 'DN-0090', at: '2026-12-10', task: '前提の作業', outcome: 'done', effectDue: '2026-12-15' },
  { id: 'DN-0091', at: '2026-12-11', task: '統合した作業', outcome: 'merged', into: 'DN-0001' },
  { id: 'DN-0092', at: '2026-12-12', task: '見送った作業', outcome: 'dropped', reopenWhen: '次の試験期' },
  { id: 'DN-0092', at: '2026-12-12', task: '見送った作業', outcome: 'observed', note: '同じ日の別の記録' },
  { id: 'DN-0093', at: '2026-12-13', task: '再発した作業', outcome: 'reopened', previousId: 'DN-0092' },
  { id: 'DN-0094', at: '2026-12-14', task: '行き先のない統合', outcome: 'merged', into: 'DN-0555' },
];
const claims = [{ id: 'DN-0002', owner: 'claude', session: 'a' }, { id: 'DN-0006', owner: 'codex', session: 'b' },
  { id: 'DN-0008', owner: 'codex', session: 'c' }, { id: 'DN-0444', owner: 'codex', session: 'd' }];
const experiments = [{ id: 'EXP-052', title: '実験', status: 'running', history: [] }];
const sold = new Set();
const board = () => backlogBoard({ text, entries, claims, experiments, today, sold });

test('全 ID を欠落・重複なく並べ、順位が付かない理由を必ず付ける', () => {
  const cards = parseBacklog(text);
  const rank = rankAll(cards, { today, sold });
  assert.deepEqual(rank.map(r => r.id).sort(), cards.map(c => c.id).sort());
  assert.equal(new Set(rank.map(r => r.id)).size, cards.length);
  for (const r of rank) assert.equal(r.position == null, r.unranked != null, r.id);
  const reason = id => rank.find(r => r.id === id).unranked;
  assert.match(reason('DN-0002'), /進行中/);
  assert.match(reason('DN-0003'), /観測待ち/);
  assert.match(reason('DN-0004'), /開始月が先/);
  assert.match(reason('DN-0009'), /判断待ち/);
  assert.equal(rank.find(r => r.id === 'DN-0003').priority.source, 'card');
  assert.equal(rank.find(r => r.id === 'DN-0001').priority.source, 'estimate');
});

test('進行枠が満杯でも、着手できる候補と空き枠 0 を同時に出す。順序は CLI と同じ', () => {
  const b = board();
  assert.equal(b.capacity, 0);
  assert.equal(b.status.wip.length, 3);
  const order = b.rank.filter(r => r.position).sort((x, y) => x.position - y.position).map(r => r.id);
  assert.deepEqual(order, ['DN-0001', 'DN-0008']);
  assert.equal(b.status.ready, b.ranked);
  const cli = dailyPlan({ text, entries, experiments, today, sold });
  assert.deepEqual(b.daily, cli);
  assert.equal(cli.run.length, 0);
  assert.deepEqual(cli.next.filter(r => r.lane !== '効果判定').map(r => r.id), order);
  assert.deepEqual(b.status, backlogStatus(text, entries, today));
});

test('日付をまたぐと期限と確認日の扱いが変わる', () => {
  const before = backlogBoard({ text, entries, claims, experiments, today: '2026-12-09', sold });
  assert.equal(before.oversights.some(o => o.kind === '期限超過'), false);
  assert.equal(board().oversights.some(o => o.kind === '期限超過' && o.id === 'DN-0001'), true);
  const later = backlogBoard({ text, entries, claims, experiments, today: '2026-12-30', sold });
  assert.equal(later.oversights.some(o => o.kind === '確認日が来た待ち' && o.id === 'DN-0005'), true);
  assert.equal(board().oversights.some(o => o.kind === '確認日が来た待ち'), false);
});

test('待ちの条件を外すと順位が付き、待ちの候補から消える', () => {
  const resumed = text.replace(' [待ち:観測] [再開:DN-0090 のあとで集計がそろったとき]', '');
  const b = backlogBoard({ text: resumed, entries, claims, experiments, today, sold });
  assert.equal(b.rank.find(r => r.id === 'DN-0003').position, 2); // 期限の来た DN-0001 の次
  assert.equal(b.oversights.some(o => o.id === 'DN-0003' && o.kind === '確認日なし'), false);
});

test('取りこぼしの候補に根拠と対処先を付け、承認待ちは自動で解除しない', () => {
  const found = board().oversights;
  const kinds = id => found.filter(o => o.id === id).map(o => o.kind);
  assert.deepEqual(kinds('DN-0003').sort(), ['前提が終了した待ち', '履歴のない参照', '確認日なし'].sort());
  assert.deepEqual(kinds('DN-0007'), ['担当の矛盾']);
  assert.deepEqual(kinds('DN-0008'), ['担当の矛盾']);
  assert.deepEqual(kinds('DN-0444'), ['担当の矛盾']);
  assert.deepEqual(kinds('DN-0094'), ['履歴のない参照']);
  assert.deepEqual(kinds('DN-0090'), ['実装済みで未計測']);
  for (const o of found) assert.ok(o.basis && o.action, o.kind);
  const approval = backlogBoard({ text: text.replace('[待ち:承認] [再開:運営者が了承したとき（確認 2026-12-30）]', '[待ち:承認] [再開:DN-0090 の完了後（確認 2026-12-30）]'),
    entries, claims, experiments, today, sold }).oversights.find(o => o.id === 'DN-0005' && o.kind === '前提が終了した待ち');
  assert.match(approval.action, /自動では解除しない/);
  assert.match(text, /\[待ち:承認\]/);
});

test('終了した ID を過去の番号で引ける。同じ日の複数の記録を消さず、無い属性は埋めない', () => {
  const closed = closedTasks(parseBacklog(text), entries);
  const of = id => closed.find(c => c.id === id);
  assert.equal(of('DN-0091').into, 'DN-0001');
  assert.equal(of('DN-0092').reopenWhen, '次の試験期');
  assert.deepEqual(of('DN-0092').reopenedAs, ['DN-0093']);
  assert.equal(of('DN-0092').events, 2);
  assert.equal(of('DN-0090').effectDue, '2026-12-15');
  assert.equal(of('DN-0090').reviewedAt, null);
  assert.equal(of('DN-0091').effectDue, null);
  assert.equal(of('DN-0093'), undefined);
  assert.equal(historyOf(entries, 'DN-0092').length, 3);
  assert.deepEqual(historyOf(entries, 'DN-0001').map(e => e.id), ['DN-0091']);
});

test('実験台帳が読めないときは今日の選定を止めて理由を返し、ほかの集計は 0 にしない', () => {
  const b = backlogBoard({ text, entries, claims, experiments: null, today, sold });
  assert.equal(b.daily, null);
  assert.match(b.dailyError, /実験台帳/);
  assert.equal(b.rank.length, 9);
  assert.throws(() => backlogBoard({ text: '', entries, claims, experiments, today, sold }), /台帳/);
  assert.throws(() => backlogBoard({ text, entries: null, claims, experiments, today, sold }), /台帳/);
});

test('操作は足りない根拠と一緒に出し、依頼文はコピーしただけでは実行されないと明記する', () => {
  const cards = parseBacklog(text);
  const ops = (id, capacity = 0) => Object.fromEntries(operationsFor(cards.find(c => c.id === id), { capacity, month: '2026-12' }).map(o => [o.op, o]));
  assert.equal(ops('DN-0001').claim.possible, false);
  assert.match(ops('DN-0001').claim.missing.join(), /上限/);
  assert.equal(ops('DN-0001', 1).claim.possible, true);
  assert.equal(ops('DN-0003').resume.possible, true);
  assert.equal(ops('DN-0001').resume.possible, false);
  assert.equal(ops('DN-0002').update.possible, false);
  assert.equal(ops('DN-0002').done.direct, false);
  assert.equal(ops('DN-0001').done.possible, false);
  const request = operationRequest({ card: cards[0], op: 'wait', version: 'abc', commit: '1234567', want: '観測待ちにする', basis: '集計がまだ' });
  assert.match(request, /まだ何も実行されていない/);
  assert.match(request, /DN-0001/);
  assert.match(request, /1234567／台帳 abc/);
  assert.match(request, /禁止/);
  assert.throws(() => operationRequest({ card: cards[0], op: 'rm', version: 'x' }), /未対応/);
});
