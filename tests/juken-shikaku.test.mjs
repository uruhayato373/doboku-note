import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SECOND_ROUTES, judgeSecond, requirementsOf, judgeConcrete, documentsFor, applicationWindow } from '../src/lib/juken-shikaku.mjs';

const c1 = SECOND_ROUTES['civil-1'].find((r) => r.key === 'c1-1st');

test('DN-1361: 1級一次合格後 1 年・補佐の経験なしでは、どの条件も満たさない', () => {
  const r = judgeSecond(c1, 1, {});
  assert.equal(r.some((c) => c.met), false);
  assert.equal(r.find((c) => c.requires === 'assistant').missing, 'assistant');
});

test('補佐の経験を申告すれば 1 年で満たし、特定実務経験の短縮は申告したときだけ 3 年で満たす', () => {
  assert.equal(judgeSecond(c1, 1, { assistant: true }).find((c) => c.requires === 'assistant').met, true);
  assert.equal(judgeSecond(c1, 3, {}).some((c) => c.met), false);
  assert.equal(judgeSecond(c1, 3, { specific: true }).find((c) => c.requires === 'specific').met, true);
  assert.equal(judgeSecond(c1, 5, {})[0].met, true, '原則の 5 年は申告なしで満たす');
});

test('requirementsOf: 短縮の条件があるルートだけ申告の種類を返す', () => {
  assert.deepEqual(requirementsOf(c1), ['specific', 'assistant']);
  assert.deepEqual(requirementsOf(SECOND_ROUTES['civil-2'][0]), []);
});

test('コンクリート: 複数の経路と境界値。分からない経歴は合否を出さない', () => {
  assert.equal(judgeConcrete('concrete-engineer', 'work', 1).status, 'met');
  assert.deepEqual(judgeConcrete('concrete-engineer', 'work', 0.5), { status: 'short', shortage: 0.5 });
  assert.equal(judgeConcrete('concrete-chief', 'work', 6.5).status, 'short');
  assert.equal(judgeConcrete('concrete-chief', 'work', 7).status, 'met');
  assert.equal(judgeConcrete('concrete-chief', 'highschool', 4).status, 'short');
  assert.equal(judgeConcrete('concrete-chief', 'license', null).status, 'met');
  assert.equal(judgeConcrete('concrete-chief', 'work', null).status, 'need-input');
  assert.equal(judgeConcrete('concrete-chief', 'other', 30).status, 'unsupported');
});

test('提出書類: 対応しない経路は推測せず空にする', () => {
  assert.deepEqual(documentsFor({ type: 'concrete-chief', routeKey: 'other' }), []);
  assert.deepEqual(documentsFor({ type: 'civil', grade: 'civil-1', exam: 'second', routeKey: 'other' }), []);
  assert.ok(documentsFor({ type: 'civil', grade: 'civil-1', exam: 'second', routeKey: 'c1-1st', assistant: true }).some((d) => d.includes('施工体制台帳')));
  assert.ok(documentsFor({ type: 'concrete-chief', routeKey: 'university' }).some((d) => d.includes('卒業証明書')));
  assert.ok(documentsFor({ type: 'surveyor' }).length > 0);
});

test('申込期間: 年度が未確定（締切を過ぎた・掲載なし）なら出さない', () => {
  const events = { applicationOpen: { date: '2026-07-01' }, applicationDeadline: { date: '2026-08-25' } };
  assert.equal(applicationWindow(events, 'applicationOpen', 'applicationDeadline', '2026-12-26'), null);
  assert.deepEqual(applicationWindow(events, 'applicationOpen', 'applicationDeadline', '2026-08-25'), { open: '2026-07-01', deadline: '2026-08-25' });
  assert.equal(applicationWindow({}, 'applicationOpen', 'applicationDeadline', '2026-01-01'), null);
});
