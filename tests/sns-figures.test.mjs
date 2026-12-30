import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadImageRules } from '../scripts/lib/image-rules.mjs';
import { applyFix, buildFigurePrompt, figureErrors, figureStage, ratioOk } from '../scripts/lib/sns-figures.mjs';

const rules = loadImageRules();
const spec = { exam: 'civil-construction-1', format: 'feed', sources: ['a'], images: [{ id: '00-cover', texts: ['最適含水比'], scene: '山形の曲線' }] };

test('正しい原稿は通り、長すぎる文字・保証の表現・根拠なしは生成の前に止まる', () => {
  assert.deepEqual(figureErrors(spec, rules.formats), []);
  const bad = { ...spec, sources: [], images: [{ id: 'a', texts: ['あ'.repeat(23), '必ず合格'], scene: 'x' }] };
  assert.equal(figureErrors(bad, rules.formats).length, 3);
});

test('判定は指示の sha に付き、原稿を変えると作り直しになる', () => {
  const row = { promptSha256: 'a', sha256: 'x', verdict: 'ok', attempts: 1 };
  assert.equal(figureStage(row, 'a'), 'ok');
  assert.equal(figureStage(row, 'b'), 'generate');
  assert.equal(figureStage({ ...row, verdict: null }, 'a'), 'audit');
  assert.equal(figureStage({ ...row, verdict: 'fail', attempts: 3 }, 'a'), 'exhausted');
  assert.equal(figureStage(applyFix({ ...row, verdict: 'fail', attempts: 3 }, '直す'), 'a'), 'generate');
});

test('指示には描く文字が全部入り、比率の外れを通さない', () => {
  const prompt = buildFigurePrompt({ image: spec.images[0], format: rules.formats.feed, rules, palette: '青' });
  assert.match(prompt, /「最適含水比」/);
  assert.equal(ratioOk({ width: 1122, height: 1402 }, rules.formats.feed), true);
  assert.equal(ratioOk({ width: 1024, height: 1536 }, rules.formats.feed), false);
});
