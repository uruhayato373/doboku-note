/** standards-heading-anchors.test.mjs — 基準書の目次の行き先が、表を囲む <section> の中の見出しにも付くことを固定する（2026-12-26 に 31 ページで切れていた） */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rehypeStandardHeadingIds } from '../src/lib/standards-heading-ids.mjs';

const heading = (tagName, value) => ({ type: 'element', tagName, properties: {}, children: [{ type: 'text', value }] });

test('MDX の部品（mdxJsxFlowElement）の中の見出しにも ID を付ける', () => {
  const inner = heading('h2', '３ 共通的工種');
  const numbered = heading('h3', '3-2-3-4 矢板工');
  const tree = { type: 'root', children: [{ type: 'mdxJsxFlowElement', name: 'section', attributes: [], children: [inner, numbered] }] };
  rehypeStandardHeadingIds({ chapterId: '3-2' })(tree);
  assert.equal(inner.properties.id, '共通的工種');
  assert.equal(numbered.properties.id, '3-2-3-4');
});
