import { test } from 'node:test';
import assert from 'node:assert/strict';
import { xLinkShapeProblems } from '../scripts/checks/check-x-utm.mjs';

test('URL の差し込み口と UTM の二重付けを止め、通常の行は通す', () => {
  assert.deepEqual(xLinkShapeProblems('解説はこちら https://doboku-note.com/links?utm_source=x&utm_medium=social'), []);
  assert.deepEqual(xLinkShapeProblems('`{URL}` を置き換える説明と [リンク](https://example.com)'), []);
  for (const line of ['詳しくは {URL}', '詳しくは【URL】', 'こちら（リンク）']) assert.match(xLinkShapeProblems(line)[0] ?? '', /url-missing/);
  for (const line of ['https://doboku-note.com/a?utm_source=x&utm_source=x', 'https://note.com/n/a?utm_source=x?utm_medium=social']) assert.match(xLinkShapeProblems(line)[0] ?? '', /utm-duplicate/);
});
