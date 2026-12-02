import { test } from 'node:test'
import assert from 'node:assert/strict'
import { styleAnswers } from '../scripts/lib/kindle-answer-style.mjs'

test('解答の見出しと正答を 1 本にまとめ、要点は覚えるポイントの枠にする。二度掛けても同じ', () => {
  const html = '<div class="ans"><p class="ans-head"><strong>解答・解説</strong></p>\n<p><strong>正答：5</strong></p><p>理由</p><div class="exampoint"><p class="ep-head"><strong>要点</strong>　まとめ</p></div></div>'
  const out = styleAnswers(html)
  assert.ok(out.includes('<span class="ah-ans">正答　5</span>'))
  assert.ok(!out.includes('<strong>正答'))
  assert.ok(out.includes('<p class="ep-title">覚えるポイント</p><p class="ep-head">まとめ</p>'))
  assert.equal(styleAnswers(out), out)
  assert.ok(styleAnswers('<p class="ans-head"><strong>解答・解説</strong></p><p><strong>正解: (3)</strong></p>').includes('正解　(3)'))
  assert.ok(styleAnswers('<p class="ans-head"><strong>解答・解説</strong></p><p>本文</p>').includes('ah-label'))
})
