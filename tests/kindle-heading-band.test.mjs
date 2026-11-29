import { test } from 'node:test'
import assert from 'node:assert/strict'
import { headingBandCss, kindleQualification } from '../scripts/lib/kindle-heading-band.mjs'
import { loadKindleCatalog } from '../scripts/lib/kindle-catalog.mjs'

test('見出しの帯は地色と文字色を両方指定し、扉の題名は帯にしない', () => {
  const css = headingBandCss('pe-first-stage')
  assert.match(css, /h1 \{ background: #16365C; color: #ffffff;/)
  // 章の中の見出しは薄い地と左の線で、章の帯と見分ける
  assert.match(css, /h2 \{ background: #e8ebef; color: #16365C; border: 0; border-left: 0.45em solid #16365C/)
  assert.match(css, /h3 \{ background: none; color: #16365C; border: 0; border-bottom: 2px solid/)
  assert.match(css, /\.cover-title h1 \{ background: transparent/)
})

test('全 Kindle 本に資格の色がある（台帳の資格から引ける）', () => {
  const books = loadKindleCatalog()
  assert.ok(books.length > 0)
  for (const b of books) assert.ok(headingBandCss(kindleQualification(b.id)), b.id)
})
