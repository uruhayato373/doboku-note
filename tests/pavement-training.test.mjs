import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePavementQuestions } from '../src/lib/pavement-questions.mjs';

const HREF = '/exam/pavement/past-exams/grade-1-r08';

const block = (no, { answer = '（2）', title = 'テスト題名', topic = '材料', pdf = true, basis = true, cond = '不適当', drill = true } = {}) => [
  `## 問題 No.${no} ${title}`,
  '',
  pdf ? `[問${no}を原本で解く（PDF 2ページ）](https://www.dohkenkyo.or.jp/Portals/0/2026_H1_i.pdf#page=2)` : '',
  '',
  '<details>',
  `**独自解答\u3000${answer}**`,
  `選ぶ条件「${cond}」`,
  basis ? '根拠\u3000[資料](https://example.org/doc)' : '根拠\u3000なし',
  '</details>',
  drill ? `[材料の演習](/exam/pavement?grade=1&topic=${topic}#pavement-drill)` : '',
].join('\n');

const run = (raw) => parsePavementQuestions(raw, 1, 8, HREF);

test('正常系: 4引数で期待の配列を返す', () => {
  assert.deepEqual(run(block(4)), [{
    grade: 1, year: 8, no: 4, topic: '材料', title: 'テスト題名', answer: 2,
    pdf: 'https://www.dohkenkyo.or.jp/Portals/0/2026_H1_i.pdf#page=2',
    href: `${HREF}#問題-no4-テスト題名`,
  }]);
});

test('CRLFを受理する', () => {
  assert.deepEqual(run(block(4).replace(/\n/g, '\r\n')), run(block(4)));
});

test('URLエンコードされた分野を受理する', () => {
  const raw = block(4, { topic: encodeURIComponent('材料') });
  assert.equal(run(raw)[0].topic, '材料');
});

test('範囲外の答えは除外する', () => {
  assert.deepEqual(run(block(4, { answer: '（9）' })), []);
});

test('原本・資料・分野が欠ける問題は除外する', () => {
  assert.deepEqual(run(block(4, { pdf: false })), []);
  assert.deepEqual(run(block(4, { basis: false })), []);
  assert.deepEqual(run(block(4, { drill: false })), []);
});

test('同じNoの2回目は除外する', () => {
  const r = run(block(4) + '\n' + block(4, { answer: '（3）' }));
  assert.equal(r.length, 1);
  assert.equal(r[0].answer, 2);
});

test('欠落した問題が後の問題の情報を拾わない', () => {
  const r = run(block(4, { answer: '' }) + '\n' + block(5, { answer: '（3）', title: '後の題' }));
  assert.deepEqual(r.map((q) => [q.no, q.answer]), [[5, 3]]);
});

test('保留番号は解答の消し忘れや後続の同番号があっても採点しない', () => {
  const held = block(4).replace('<details>', '<details>\n**判定保留**');
  assert.deepEqual(run(held + '\n' + block(4)), []);
  assert.deepEqual(run(block(4, { basis: false }) + '\n' + block(4)), []);
  assert.deepEqual(run(block(4).replace('</details>', '**独自解答　（3）**\n</details>')), []);
});

test('原本の代わりに後続の参考リンクやクエリの年度を拾わない', () => {
  const ref = 'https://www.dohkenkyo.or.jp/Portals/0/2026_H1_i.pdf#page=2';
  for (const wrong of ['2025_H1_i.pdf', '2026_H2_i.pdf', '12026_H1_i.pdf', '2025_H1_i.pdf?x=2026_H1_i.pdf']) {
    assert.deepEqual(run(block(4).replace('2026_H1_i.pdf', wrong).replace('https://example.org/doc', ref)), []);
  }
});
