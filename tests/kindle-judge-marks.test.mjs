// 正誤の印 ✅❌ が、どのビルダーの本でも ○× になって出ることを固定する（DN-1435）。
// 全ビルダーが writeEpub を通るので、書き出した EPUB の中身で確かめる。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { writeEpub, xhtmlDoc } from '../scripts/lib/epub-writer.mjs'

// EPUB（zip）から 1 ファイルを取り出す（ローカルヘッダを先頭から順に読む）
function readEntry(buf, want) {
  for (let at = 0; buf.readUInt32LE(at) === 0x04034b50;) {
    const size = buf.readUInt32LE(at + 18)
    const nameEnd = at + 30 + buf.readUInt16LE(at + 26)
    const dataAt = nameEnd + buf.readUInt16LE(at + 28)
    const body = buf.subarray(dataAt, dataAt + size)
    if (buf.toString('utf8', at + 30, nameEnd) === want) return (buf.readUInt16LE(at + 8) ? inflateRawSync(body) : body).toString('utf8')
    at = dataAt + size
  }
  return null
}

test('書き出した EPUB の本文では ✅❌ が ○× になり、ほかの文字は変わらない', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kindle-judge-'))
  try {
    const path = writeEpub({
      meta: { title: '見本', author: 'a', publisher: 'p', description: 'd', rights: 'r', date: '2026-12-30' },
      css: '',
      pages: [{ id: 'p1', href: 'p1.xhtml', label: '1', content: xhtmlDoc('1', '<li>正しい ✅</li><li>誤り ❌\uFE0F</li><li>3×4・①</li>') }],
    }, { outDir: dir, fileName: 'x.epub' })
    const page = readEntry(readFileSync(path), 'OEBPS/p1.xhtml')
    assert.ok(page.includes('<li>正しい ○</li><li>誤り ×</li><li>3×4・①</li>'), page)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
