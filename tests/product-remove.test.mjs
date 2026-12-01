import { test } from 'node:test'
import assert from 'node:assert/strict'
import { removalErrors } from '../scripts/lib/product-registry.mjs'

const row = (id, catalog, channel = 'kindle') => ({ id: `kindle-${id}`, channel, catalog: { id, ...catalog } })

test('消せるのは出品前の Kindle の行だけ。出した本と、残る行から指されている行は消さない', () => {
  const products = [row('a', { status: 'ready' }), row('b', { status: 'live', asin: 'B0' }), row('c', { status: 'draft', draftAsin: 'A1' }), row('d', { status: 'ready' }), row('e', { status: 'live', supersededBy: ['d'] })]
  assert.deepEqual(removalErrors(products, ['kindle-a']), [])
  assert.equal(removalErrors(products, ['kindle-b']).length, 1)
  assert.equal(removalErrors(products, ['kindle-c']).length, 1)
  assert.equal(removalErrors(products, ['kindle-d']).length, 1)
  assert.equal(removalErrors(products, ['kindle-x']).length, 1)
})
