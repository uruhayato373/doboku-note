// 演習の画面の件数・年度（src/config/quiz-summary.json）はデータの集計と一致し、結果の教材は PDF の収録範囲に合わせる（DN-1548）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { SOURCES, applyAnswerGate, buildDataset } from '../scripts/build/build-quiz-data.mjs';
import { quizSummary } from '../scripts/lib/quiz-summary.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { pe1ResultProduct } from '../src/lib/quiz/pe-first-stage-coverage.mjs';

const read = (path) => readFileSync(`${REPO_ROOT}/${path}`, 'utf8');
const summary = JSON.parse(read('src/config/quiz-summary.json'));
const gate = JSON.parse(read('src/config/answer-gate.json'));

test('画面の件数・年度・解説を絞った範囲は配信データの集計と一致する', () => {
  const web = SOURCES.filter((s) => s.web !== false);
  assert.equal(web.length, 2);
  for (const source of web) {
    const { dataset } = applyAnswerGate(buildDataset(source));
    assert.deepEqual(summary.exams[source.exam], JSON.parse(JSON.stringify(quizSummary(dataset, gate))), source.exam);
  }
  const pe = summary.exams['pe-first-stage'];
  assert.equal(pe.scored, 1941);
  assert.equal(pe.gated.questions, 175);
  assert.equal(summary.exams['civil-1'].yearList.length, summary.exams['civil-1'].years);
  assert.equal(summary.exams['civil-1'].gated, null);
});

test('演習の画面に件数・年度・「全選択肢解説」を手で書かない', () => {
  const files = [
    'src/app/tools/kakomon-quiz/KakomonQuizClient.tsx',
    'src/app/tools/kakomon-quiz/page.tsx',
    'src/app/tools/kakomon-quiz/pe-first-stage/page.tsx',
    'src/lib/tools.ts',
  ];
  for (const file of files) {
    assert.doesNotMatch(read(file), /1,826|count: 9[123] |全選択肢(の)?解説|令和7年度 問題A/, file);
  }
});

const pageMatch = JSON.parse(read('config/products.json')).products.find((p) => p.id === 'pe1-takuitsu-pdf').catalog.pageMatch;
const q = (year, subject) => ({ year, subject });
const result = (questions, specialty = 'construction') => pe1ResultProduct({ pageMatch, questions, specialty });

test('結果の教材: 収録内は PDF、上下水道部門と収録外の年度は暗記ノート、混在は注記つき', () => {
  assert.deepEqual(result([q('r07', 'basic'), q('r07', 'construction')]), { product: 'pdf', notice: null });
  for (const year of ['r08', 'h30', 'r01-retry']) {
    assert.deepEqual(result([q(year, 'basic'), q(year, 'construction')]), { product: 'review', notice: null }, year);
  }
  const water = result([q('r07', 'basic'), q('r07', 'water-supply')], 'water-supply');
  assert.equal(water.product, 'review');
  assert.match(water.notice, /上下水道部門の専門科目は含みません/);
  assert.equal(result([q('r07', 'basic')], 'water-supply').product, 'review');
  assert.equal(result([q('r07', 'construction')], 'water-supply').product, 'pdf');
  const mixed = result([q('r07', 'basic'), q('r08', 'construction')]);
  assert.equal(mixed.product, 'pdf');
  assert.match(mixed.notice, /収録していない年度/);
});

test('演習の下の商品カードにも、専門科目が建設部門向けである注記を出す', () => {
  assert.match(read('src/app/tools/kakomon-quiz/pe-first-stage/page.tsx'), /notice="[^"]*上下水道部門の専門科目は含みません/);
});
