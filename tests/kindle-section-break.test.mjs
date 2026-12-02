import { test } from 'node:test'
import assert from 'node:assert/strict'
import { markSectionBreaks } from '../scripts/lib/kindle-section-break.mjs'

const count = (s) => (s.match(/sec-break/g) || []).length

test('はじめに: h1 が複数なら 2 つ目以降の h1、1 つなら 2 つ目以降の h2', () => {
  const a = markSectionBreaks('<h1>はじめに</h1><h1>出題傾向</h1><h2>基礎</h2><h1>学習ガイド</h1>', 'front')
  assert.equal(count(a), 2)
  assert.ok(a.includes('<h1 class="sec-break">出題傾向</h1>') && a.includes('<h2>基礎</h2>'))
  const b = markSectionBreaks('<h1>書名</h1><h2>はじめに</h2><h2>出題傾向</h2><h2>学習ガイド</h2>', 'front')
  assert.equal(count(b), 2)
  assert.ok(b.includes('<h2>はじめに</h2>'))
})

test('択一の章: 2 問目以降の問題を改ページ。章の題名の直後は分けない', () => {
  const html = '<h1>択一式（40問）</h1><h2>Ⅰ-1-1</h2><div class="ans">a</div><h2>Ⅰ-1-2</h2><h2>問題 No.3</h2><h2>外観調査</h2>'
  const out = markSectionBreaks(html, 'questions')
  assert.equal(count(out), 2)
  assert.ok(out.includes('<h2>Ⅰ-1-1</h2>') && out.includes('<h2>外観調査</h2>'))
})

test('記述式の章: 想定工事・模範解答と章内の h1。ans-break は重ねない。二度掛けても同じ', () => {
  const html = '<h1>章</h1><h2>試験問題</h2><h2 class="ans-break">想定工事①</h2><h2>想定工事②</h2><h2>フル模範解答（4設問）</h2><h1>備え</h1><h2>品質管理</h2>'
  const out = markSectionBreaks(html, 'essay')
  assert.equal(count(out), 3)
  assert.equal(markSectionBreaks(out, 'essay'), out)
})

test('群の見出しは次の問題と一緒に改ページする。二度掛けても同じ', () => {
  const html = '<h1>基礎（30問）</h1><h2>Ⅰ-3-5</h2><p>問</p><h2>Ⅰ-3-6</h2><p>問</p><p>4群 材料に関するもの</p>\n<h2>Ⅰ-4-1</h2>'
  const out = markSectionBreaks(html, 'questions')
  assert.ok(out.includes('<p class="sec-break">4群 材料に関するもの</p>\n<h2>Ⅰ-4-1</h2>'))
  assert.equal(markSectionBreaks(out, 'questions'), out)
})
