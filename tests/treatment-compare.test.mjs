/**
 * 待遇の比較（/tools/career-check・DN-1498）。守りたい事故:
 *   - 未入力や「わからない」で結果が出ない／分からない条件に良い・悪いを付ける
 *   - 選んだ条件を保存・送信する／比較の結果に広告を混ぜる
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadTsModule } from './lib/load-ts.mjs';

const { compareTreatment, EMPTY_TREATMENT, TREATMENT_CONDITIONS, TREATMENT_READS, UNKNOWN } = await loadTsModule('src/lib/treatment-compare.ts');

test('全部「わからない」でも結果を返し、4 条件の確かめ方を両側に出す', () => {
  const r = compareTreatment(EMPTY_TREATMENT);
  assert.equal(r.better.length + r.worse.length + r.same.length, 0);
  assert.equal(r.ask.current.length, 4);
  assert.equal(r.ask.candidate.length, 4);
  assert.match(r.headline, /まだ比べられる条件がありません/);
});

test('全組合せで、条件ごとに良い・悪い・同じ・不明のどれか 1 つに入る', () => {
  let n = 0;
  const values = (c) => [UNKNOWN, ...c.options.map((o) => o.value)];
  const pairs = TREATMENT_CONDITIONS.map((c) => values(c).flatMap((a) => values(c).map((b) => ({ current: a, candidate: b }))));
  for (const a of pairs[0]) for (const b of pairs[1]) for (const c of pairs[2]) for (const d of pairs[3]) {
    const input = { allowance: a, overtime: b, holiday: c, transfer: d };
    const r = compareTreatment(input);
    const known = [a, b, c, d].filter((x) => x.current !== UNKNOWN && x.candidate !== UNKNOWN).length;
    assert.equal(r.better.length + r.worse.length + r.same.length, known);
    assert.ok(r.headline && r.advice);
    n += 1;
  }
  assert.equal(n, 16 ** 4);
});

test('良くなる条件が無ければ相談を急がせず、悪くなる条件があれば先に決めることを示す', () => {
  const one = (key, current, candidate) => ({ ...EMPTY_TREATMENT, [key]: { current, candidate } });
  assert.match(compareTreatment(one('holiday', 'full', 'some')).headline, /良くなる条件はありません/);
  assert.match(compareTreatment(one('holiday', 'some', 'full')).headline, /候補先のほうが良い/);
  const mixed = { ...one('holiday', 'some', 'full'), transfer: { current: 'local', candidate: 'nationwide' } };
  const r = compareTreatment(mixed);
  assert.deepEqual([r.better, r.worse], [['休日'], ['転勤の範囲']]);
  assert.match(r.advice, /譲れない条件/);
});

test('選んだ条件を保存・送信せず、広告を置かない。結果の表示と記事への遷移は別に数える', () => {
  const ui = readFileSync('src/app/tools/career-check/TreatmentCompare.tsx', 'utf8');
  for (const ng of ['localStorage', 'sessionStorage', 'fetch(', '<textarea', '<input', 'CareerAffiliate', '"data-cta": "affiliate"']) assert.ok(!ui.includes(ng), `${ng} がある`);
  const sent = ui.match(/gtag\.event\([^;]*\);/gu);
  assert.equal(sent.length, 1);
  assert.doesNotMatch(sent[0], /input|result\./u);
  assert.equal(TREATMENT_READS[0].label, 'agent-comparison');
  assert.match(TREATMENT_READS[0].href, /guide\/career-agent-comparison|guide-career-agent-comparison/u);
});
