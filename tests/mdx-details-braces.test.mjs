// tests/mdx-details-braces.test.mjs
// DN-1426: <details> の中の裸の波括弧（preprocessMDX が式として素通りさせる）を 0-5 が止める。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDetailsBareBraces } from '../scripts/lib/mdx-details-braces.mjs';
import { lintDetailsBareBraces } from '../scripts/lib/mdx-hygiene-rules.mjs';

const scan = (t) => findDetailsBareBraces(t.split('\n')).map((h) => h.line);

test('details 内の裸の波括弧を検出', () => {
  assert.deepEqual(scan('<details>\n<summary>解答</summary>\n\n正しい順は {2, 4, 1, 3} です。\n\n</details>'), [4]);
});

test('details の外・コード・KaTeX・JSX 属性・MDX コメントは対象外', () => {
  const t = [
    '外 {a}',
    '<details>',
    '<summary>解答</summary>',
    '',
    '`{2, 4}` と $\\{x\\}$ と',
    '$$',
    '\\{a, b\\}',
    '$$',
    '```',
    '{x: 1}',
    '```',
    '<ArticleImage src="a" alt="b" width={400} />',
    '<RelatedKeywords items={[',
    '  { slug: "a", label: "b" },',
    ']} />',
    '{/* メモ {x} */}',
    '',
    '</details>',
  ].join('\n');
  assert.deepEqual(scan(t), []);
});

test('0-5 は HIGH で件数を数える', () => {
  const f = [];
  lintDetailsBareBraces('<details>\n\n{Red, Green}\n\n</details>'.split('\n'), f);
  assert.equal(f.length, 1);
  assert.equal(f[0].rule, '0-5');
  assert.equal(f[0].severity, 'HIGH');
});
