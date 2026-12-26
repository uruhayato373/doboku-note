/** rehype-bare-urls.test.mjs — 基準書の裸の URL が、後ろの括弧・和文・\_ を巻き込まずにリンクになることを固定する */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import rehypeBareUrls, { splitBareUrls } from '../src/lib/rehype-bare-urls.mjs';

const a = 'http://example.jp/a.html';
test('URL の後ろの括弧・和文はリンクに含めない', () => {
  assert.deepEqual(splitBareUrls(`${a}）を参照。`), [{ url: a }, '）を参照。']);
  assert.deepEqual(splitBareUrls(`${a})より`), [{ url: a }, ')より']);
  assert.deepEqual(splitBareUrls(`${a}なお、記入は`), [{ url: a }, 'なお、記入は']);
});
test('\\_ は _ に戻し、対になった括弧と 2 本目の URL を保つ', () => {
  assert.deepEqual(splitBareUrls('http://example.jp/for\\_company/x.html'), [{ url: 'http://example.jp/for_company/x.html' }]);
  assert.deepEqual(splitBareUrls('http://example.jp/a_(b)'), [{ url: 'http://example.jp/a_(b)' }]);
  assert.deepEqual(splitBareUrls(`${a}）（${a}）`), [{ url: a }, '）（', { url: a }, '）']);
});
test('原本の「\\>」の名残の \\ は消す', () => {
  assert.deepEqual(splitBareUrls(`${a}\\`), [{ url: a }]);
});
test('名前を付けたリンクは変えない', () => {
  const named = { type: 'element', tagName: 'a', properties: { href: a }, children: [{ type: 'text', value: '国土交通省' }] };
  const tree = { type: 'root', children: [named] };
  rehypeBareUrls()(tree);
  assert.deepEqual(tree.children, [named]);
});

test('行き先の無い書きかけの URL はリンクにしない', () => {
  assert.deepEqual(splitBareUrls('http://www.・・・、○○'), ['http://www.・・・、○○']);
});
