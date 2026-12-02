import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answerBreakIndex, answerBreakMissing, markAnswerBreak } from '../scripts/lib/kindle-answer-break.mjs'

test('記述式の章: 問題の見出しの後の、最初の答案側の見出しを改ページで始める', () => {
  // 建設部門（試験問題 → 問題本文の h2 → 設問構成）
  assert.equal(answerBreakIndex(['試験問題（令和7年度 選択科目II-1）', 'II-1', '設問構成と論述方針', 'フル模範解答']), 2)
  // 経験記述（問題の再掲 → 想定工事①）
  assert.equal(answerBreakIndex(['令和4年度 問題1（試験問題・再掲）', '想定工事①：道路拡幅 擁壁工事', '想定工事②']), 1)
  // 問題の見出しが無い章（想定工事の記入例集・学科記述のノート）は対象外
  assert.equal(answerBreakIndex(['〔工事概要〕（記入例）', '品質管理']), -1)
  assert.equal(answerBreakIndex(['出る順① 打重ね時間間隔', '直前チェック']), -1)
})

test('markAnswerBreak は該当の h2 にだけ ans-break を付け、answerBreakMissing はそれを確かめる', () => {
  const html = '<h1>章</h1><h2>試験問題（R7）</h2><p>問</p><h2>II-1</h2><p>設問</p><h2 id="x">設問構成と論述方針</h2><p>答</p><h2>フル模範解答</h2>'
  assert.match(answerBreakMissing(html), /設問構成と論述方針/)
  const out = markAnswerBreak(html)
  assert.equal((out.match(/ans-break/g) || []).length, 1)
  assert.ok(out.includes('<h2 id="x" class="ans-break">設問構成と論述方針</h2>'))
  assert.equal(answerBreakMissing(out), null)
  assert.equal(markAnswerBreak('<h2>品質管理</h2>'), '<h2>品質管理</h2>')
})
