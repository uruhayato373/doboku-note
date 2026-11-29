import { test } from 'node:test'
import assert from 'node:assert/strict'
import { headingBandCss, kindleQualification } from '../scripts/lib/kindle-heading-band.mjs'
import { loadKindleCatalog } from '../scripts/lib/kindle-catalog.mjs'

test('見出しの帯は地色と文字色を両方指定し、扉の題名は帯にしない', () => {
  const css = headingBandCss('pe-first-stage')
  assert.match(css, /h1 \{ background: #16365C; color: #ffffff;/)
  assert.match(css, /h2 \{ background: #16365C; color: #ffffff;/)
  assert.match(css, /\.cover-title h1 \{ background: transparent/)
})

test('全 Kindle 本に資格の色がある（台帳の資格から引ける）', () => {
  const books = loadKindleCatalog()
  assert.ok(books.length > 0)
  for (const b of books) assert.ok(headingBandCss(kindleQualification(b.id)), b.id)
})
