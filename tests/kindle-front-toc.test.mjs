import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mdToXhtml, frontTocEntries } from '../scripts/lib/kindle-md.mjs'

test('前付けの 2 つ目以降の h1 を目次へ足し、id を振る', () => {
  const html = '<h1>はじめに</h1><p>a</p><h1 class="sec-break">この科目の出題傾向</h1><h1 class="sec-break">学習ガイド</h1>'
  const { html: out, entries } = frontTocEntries(html, 'p-front.xhtml')
  assert.deepEqual(entries, [
    { href: 'p-front.xhtml#fm-2', label: 'この科目の出題傾向' },
    { href: 'p-front.xhtml#fm-3', label: '学習ガイド' },
  ])
  assert.ok(out.includes('<h1 class="sec-break" id="fm-2">') && out.includes('<h1>はじめに</h1>'))
})

test('h1 が 1 つだけなら目次を足さない', () => {
  const { html, entries } = frontTocEntries('<h1>書名</h1><h2>x</h2>', 'p-front.xhtml')
  assert.equal(entries.length, 0)
  assert.equal(html, '<h1>書名</h1><h2>x</h2>')
})

test('設問(1)の後に注記の段落が挟まっても、後ろの番号付きリストは原稿の番号から始まる', () => {
  const md = '1. 課題を示せ。（※）\n   なお、観点は限る。\n   （※）観点を先に述べよ。\n2. 最も重要な課題を挙げよ。\n3. 懸念を示せ。\n4. 要件を述べよ。'
  const out = mdToXhtml(md)
  assert.ok(out.includes('<ol class="opts"><li>課題を示せ。'))
  assert.ok(out.includes('<ol class="opts" start="2"><li>最も重要な課題を挙げよ。</li><li>懸念を示せ。</li><li>要件を述べよ。</li></ol>'))
})

test('空行を挟む loose list は 1 つの <ol> のまま（start を付けない）', () => {
  const out = mdToXhtml('1. a\n\n2. b\n\n3. c')
  assert.equal((out.match(/<ol/g) || []).length, 1)
  assert.ok(!out.includes('start='))
})
