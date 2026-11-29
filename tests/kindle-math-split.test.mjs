import { test } from 'node:test'
import assert from 'node:assert/strict'
import katex from 'katex'
import { splitTex } from '../scripts/lib/kindle-math-split.mjs'

test('短い式と環境は分けない', () => {
  assert.deepEqual(splitTex('x = 1'), ['x = 1'])
  assert.equal(splitTex('\\begin{aligned} a &= b + c + d + e + f + g + h + i + j + k + l + m \\end{aligned}').length, 1)
})

test('長い式は関係記号の前で分け、括弧の中は分けない。分けた各部分は組版できる', () => {
  const tex = '200 = R\\times\\frac{(1.03)^3-1}{0.03\\times(1.03)^3} = R\\times\\frac{1.0927-1}{0.03\\times 1.0927} = R\\times 2.8286'
  const parts = splitTex(tex)
  assert.ok(parts.length >= 3)
  assert.equal(parts.join(' '), tex)
  for (const p of parts) katex.renderToString(p, { output: 'mathml', throwOnError: true })
  const long = '161.7+360/3.15+303.2+370.4\\approx 161.7+114.3+303.2+370.4=949.6'
  assert.ok(splitTex(long).length >= 3)
  assert.deepEqual(splitTex('\\left(a+b+c+d+e+f+g+h+i+j+k+l+m+n+o+p+q\\right)'), ['\\left(a+b+c+d+e+f+g+h+i+j+k+l+m+n+o+p+q\\right)'])
})
