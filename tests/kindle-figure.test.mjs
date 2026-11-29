import { test } from 'node:test'
import assert from 'node:assert/strict'
import { figureWidthPercent, fitFigures, kindleFigureEm } from '../scripts/lib/kindle-figure.mjs'

test('縦長の図は幅を狭め、横長はそのまま', () => {
  assert.equal(figureWidthPercent(0.5), null)
  assert.equal(figureWidthPercent(1), 75)
  assert.equal(figureWidthPercent(1.5), 50)
  assert.equal(figureWidthPercent(3), 45)
})

test('見出し直後の図は最初の段落の後ろへ移り、縦長なら幅の指定が付く', () => {
  const html = '<h2 class="sec-break">Ⅰ-3-6</h2>\n<div class="fig"><img src="img/a.jpg" alt="図"/></div>\n<p>下図に示すように</p>\n<p>続き</p>'
  const out = fitFigures(html, new Map([['img/a.jpg', 1.3]]))
  assert.ok(out.indexOf('下図に示すように') < out.indexOf('class="fig"'))
  assert.ok(out.includes('style="width:58%"'))
  assert.equal(fitFigures(out, new Map([['img/a.jpg', 1.3]])), out)
})

test('文字を測れた図は em で幅を決め、縦長の上限（%）を超えない', () => {
  assert.equal(kindleFigureEm(421, 42), 13)
  assert.equal(kindleFigureEm(400, 200), 12)
  const out = fitFigures('<p><img src="img/a.jpg" alt="x"/></p>', new Map([['img/a.jpg', 2.1]]), new Map([['img/a.jpg', 13]]))
  assert.ok(out.includes('style="width:13em;max-width:45%"'))
})
