/**
 * tensaku-draft-guards.test.mjs — 資格をまたぐ添削の下書きゲート D1〜D5 の通る例・落ちる例（値はすべて架空）
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, extractQuotes, readAxesFromProfile } from '../scripts/lib/tensaku-draft-guards.mjs';

const TRANSCRIPT = '私は架空市の浄水場で改築を担当した。ポンプ設備を3台更新し、停止時間を2時間に抑える計画を立てた。関係者との調整を重ねて進めた。';
const AXES = ['題意への応答', '管理の視点'];
const GOOD = [
  '全体: B',
  '',
  '| 観点 | 判定 | 理由 |',
  '|---|---|---|',
  '| 題意への応答 | A | 問いの順に答えている |',
  '| 管理の視点 | B | 施策を選んだ理由が薄い |',
  '',
  '直したい箇所（3 行目）: 「停止時間を2時間に抑える計画を立てた」は目的が見えない。',
].join('\n');
const codes = (r) => r.violations.map((v) => v.code);
const run = (extra = '', o = {}) => checkDraft(`${GOOD}\n${extra}`, { transcript: TRANSCRIPT, axes: AXES, ...o });

test('通る例: 5 項目すべて満たす下書きは違反 0 で、実検査の件数が出る', () => {
  const r = run('## 組み直しの例\nご自身の事実に置き換えてください。ポンプを〇〇台更新し、停止時間を2時間に抑える。');
  assert.deepEqual(codes(r), []);
  assert.equal(r.stats.quotes.inspected, 1);
  assert.equal(r.stats.axes.ok, 2);
  assert.equal(r.stats.example.blanks, 1);
});

test('D1: 採点の断定・採点者を名乗る・合否の断定を止める。断り書きは通す', () => {
  assert.ok(codes(run('この書き方は減点必至です。')).includes('D1_OVERCLAIM'));
  assert.ok(codes(run('採点者として見ると弱い。')).includes('D1_SELF_ID'));
  assert.ok(codes(run('このままでは不合格です。')).includes('D1_VERDICT_CLAIM'));
  assert.deepEqual(codes(run('A/B/C はこちらで決めた目安で、試験の採点とは別のものです。合格を保証するものではありません。')), []);
});

test('D2: URL・note・サイト名・連絡先を止める。callout の [!note] は通す', () => {
  assert.ok(codes(run('詳しくは https://example.com を。')).some((c) => c.startsWith('D2_')));
  assert.ok(codes(run('note の記事も参考に。')).includes('D2_OFFSITE_NAME'));
  assert.ok(codes(run('doboku-note をどうぞ。')).some((c) => c.startsWith('D2_')));
  assert.deepEqual(codes(run('> [!note] 下書きです')), []);
});

test('D3: 答案に無い引用を止める（空白・全角数字の違いは同じ）。短いラベルは引用に数えない。引用ゼロも止める', () => {
  assert.ok(codes(run('「地下水位を下げて掘削した」と書いている。')).includes('D3_QUOTE_NOT_FOUND'));
  assert.deepEqual(codes(run('「停止時間を ２時間に 抑える」も同じ箇所。')), []);
  assert.deepEqual(codes(run('「A」と「現状」は用語。')), []);
  const none = checkDraft('全体: B', { transcript: TRANSCRIPT });
  assert.ok(codes(none).includes('D3_NO_QUOTES'));
  assert.equal(extractQuotes('「あいうえお…かきくけこ」').length, 2);
});

test('D4: 全体の判定・観点の行・A/B/C・理由のどれが欠けても止める', () => {
  const noOverall = GOOD.replace('全体: B', '');
  assert.ok(codes(checkDraft(noOverall, { transcript: TRANSCRIPT, axes: AXES })).includes('D4_NO_OVERALL'));
  const noRow = GOOD.replace(/\| 管理の視点.*\n/, '');
  assert.ok(codes(checkDraft(noRow, { transcript: TRANSCRIPT, axes: AXES })).includes('D4_AXIS_MISSING'));
  const badV = GOOD.replace('| A |', '| 良 |');
  assert.ok(codes(checkDraft(badV, { transcript: TRANSCRIPT, axes: AXES })).includes('D4_AXIS_BAD_VERDICT'));
  const noReason = GOOD.replace('施策を選んだ理由が薄い', '');
  assert.ok(codes(checkDraft(noReason, { transcript: TRANSCRIPT, axes: AXES })).includes('D4_AXIS_NO_REASON'));
  assert.equal(checkDraft(GOOD, { transcript: TRANSCRIPT }).stats.axes.checked, false);
});

test('D5: 組み直し例の答案に無い数値・注記なし・診断への例を止める。字数・設問番号は数えない', () => {
  assert.ok(codes(run('## 組み直しの例\nご自身の事実で。ポンプを5台更新した。')).includes('D5_UNGROUNDED_NUMBER'));
  assert.ok(codes(run('## 組み直しの例\nポンプを3台更新した。')).includes('D5_NO_NOTE'));
  assert.deepEqual(codes(run('## 組み直しの例（180字）\nご自身の事実で。(1) 3台を更新し、2時間に抑える。')), []);
  assert.ok(codes(run('## 書き換え例\nご自身の事実で。', { mode: 'shindan' })).includes('D5_REWRITE_IN_SHINDAN'));
});

test('transcript なしは D3・D5 を未検査として返す', () => {
  const r = checkDraft(GOOD, { axes: AXES });
  assert.equal(r.stats.quotes.checked, false);
  assert.equal(r.stats.example.checked, false);
});

test('プロファイルの観点行を読む', () => {
  assert.deepEqual(readAxesFromProfile('x\n観点（機械検査が読む）: 甲 / 乙、丙\ny'), ['甲', '乙', '丙']);
  assert.deepEqual(readAxesFromProfile('無し'), []);
});
