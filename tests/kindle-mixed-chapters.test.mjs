import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs'

test('択一と解説の混在巻で節を問数にせず、独自問題の出典を目次・本文と整合させる', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'kindle-mixed-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const sources = ['textbook', 'primary'].map((group) => {
    const path = join(dir, group + '.mdx')
    writeFileSync(path, ['---', 'title: ' + group, 'group: ' + group, '---', '', '## 項目', '', '本文'].join('\n'))
    return path
  })
  const spec = join(dir, 'spec.json')
  writeFileSync(spec, JSON.stringify({ bookId: 'g-01', title: '例', subtitle: '解説と演習', creditBody: '独自演習', sources }))
  const log = execFileSync(process.execPath, [join(REPO_ROOT, 'scripts/build/build-pe1-kindle.mjs'), '--spec', spec, '--outDir', dir], { encoding: 'utf8' })
  assert.match(log, /収録: 2 章 \/ 1 問/)
  const read = (name) => execFileSync('unzip', ['-p', join(dir, 'g-01.epub'), 'OEBPS/' + name], { encoding: 'utf8' })
  assert.doesNotMatch(read('nav.xhtml') + read('chap-01.xhtml'), /textbook（/)
  assert.match(read('chap-02.xhtml'), /primary（1問）/)
  assert.match(read('p-credit.xhtml'), /独自演習/)
  assert.match(read('content.opf'), /独自演習/)
})
