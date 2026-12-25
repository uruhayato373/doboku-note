// tests/note-body-verdict.test.mjs — EXP-081 の採用の目安の境界（1,000 表示・30 クリック・1.2 倍・3 ポイント）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeNoteBodyExperiment, splitBalance, EXP081_RULE } from '../scripts/lib/note-body-verdict.mjs';

const window = { startDate: EXP081_RULE.from, endDate: EXP081_RULE.to };
const make = ({ s = [1000, 36], t = [1000, 30], sr = [500, 235], tr = [500, 250] } = {}) => ({
  arms: [{ variant: 'study', impressions: s[0], clicks: s[1], ctr: s[0] ? s[1] / s[0] : null }, { variant: 'text', impressions: t[0], clicks: t[1], ctr: t[0] ? t[1] / t[0] : null }],
  reading: [{ variant: 'study', views: sr[0], ends: sr[1], endRate: sr[0] ? sr[1] / sr[0] : null }, { variant: 'text', views: tr[0], ends: tr[1], endRate: tr[0] ? tr[1] / tr[0] : null }],
});

test('ちょうど 1,000 表示・30 クリック・1.2 倍・3 ポイント低下は採用の目安を満たす', () => {
  assert.equal(judgeNoteBodyExperiment(make(), window).verdict, 'adopt');
});
test('1 つでも届かなければ保留し、理由を返す', () => {
  for (const [input, reason] of [[{ s: [999, 36] }, /study の表示 999/], [{ t: [1000, 29] }, /text のクリック 29/], [{ s: [1000, 35] }, /1.2 倍/], [{ sr: [500, 234] }, /3 ポイント/], [{ sr: [0, 0], tr: [0, 0] }, /到達率が無い/], [{ sr: [300, 141], tr: [500, 250] }, /割当が半々/]]) {
    const r = judgeNoteBodyExperiment(make(input), window);
    assert.equal(r.verdict, 'hold');
    assert.match(r.reasons.join('\n'), reason);
  }
});
test('判定窓と違う期間では、数字が良くても勝敗を付けない', () => {
  assert.equal(judgeNoteBodyExperiment(make(), { startDate: '2026-11-27', endDate: '2026-12-24' }).verdict, 'hold');
});
test('割当の偏りは 0 件を偏りと呼ばない', () => {
  assert.equal(splitBalance(0, 0).suspicious, false);
  assert.equal(splitBalance(500, 500).suspicious, false);
  assert.equal(splitBalance(131, 174).suspicious, true);
});
