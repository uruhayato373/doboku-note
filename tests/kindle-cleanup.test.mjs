import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanupMdx, cleanupNote, collapseRules } from '../scripts/lib/kindle-cleanup.mjs'
import { mdToXhtml } from '../scripts/lib/kindle-md.mjs'

test('MDX の注記・div・コールアウトの記号を残さない', () => {
  const out = cleanupMdx('{/* source: x */}\n<div className="list-plain">\n(1) a\n</div>\n> [!important] 出所について\n> 本文')
  assert.ok(!/\{\/\*|<div|\[!/.test(out))
  assert.ok(out.includes('> **出所について**') && out.includes('(1) a'))
})

test('note の言い回しを本の言い方にし、有料マガジンへ誘う行を落とす', () => {
  const out = cleanupNote('本記事の構成: 前半\nこの記事で整理した\n本記事は全6記事の収録記事です。有料マガジンも\n本マガジンでの収録記事')
  assert.equal(out, '本章の構成: 前半\n本章で整理した\n本書の収録章')
})

test('区切り線は続けない・4 段目の見出しは h4', () => {
  assert.equal(collapseRules('<hr/>\n<hr/>\n<p>x</p>'), '<hr/>\n<p>x</p>')
  assert.equal(mdToXhtml('#### III-1-(1) 課題'), '<h4>III-1-(1) 課題</h4>')
})
