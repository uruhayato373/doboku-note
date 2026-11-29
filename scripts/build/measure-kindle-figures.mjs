#!/usr/bin/env node
/**
 * measure-kindle-figures.mjs — Kindle の本に入る図の中の文字の高さを測り、本文の文字の大きさに合わせた表示幅（em）を
 * content/kindle/figure-width.json に書く（2026-11-29 運営者の指摘: 縦長の図が画面いっぱいになり、図の中の文字が大きすぎる）。
 *
 *   node scripts/build/measure-kindle-figures.mjs            # 全部測って書く
 *   node scripts/build/measure-kindle-figures.mjs --dry-run  # 書かずに件数だけ
 *
 * 幅を em で書くので、読者が文字の大きさを変えると図も一緒に変わる。大きい方の文字（上から 4 分の 1 の高さ）が
 * 本文と同じ大きさになる幅（サイトの measure-figure-text-size と同じ考え方で、倍率は kindle-figure.mjs）。サイトは文字の多い図だけ測るが、
 * Kindle は日本語・数字が 2 つ読めれば測る（縦長で文字の少ない図ほど大きくなりすぎるため）。
 * 罠: Mac の手元専用（tesseract・identify）。図を足したり差し替えたりしたら回し直し、本を作り直す。
 *
 * npm run measure-kindle-figures — Kindle の図の中の文字を測り、本文に合わせた表示幅（em）の台帳を書く。取得の失敗が半分を超えたら exit 2
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { figureToPng, measureFigureText } from '../lib/figure-text-measure.mjs'
import { loadKindleCatalog } from '../lib/kindle-catalog.mjs'
import { kindleFigureEm, textHeight, KINDLE_FIGURE_WIDTH_PATH } from '../lib/kindle-figure.mjs'
import { REPO_ROOT } from '../lib/repository-paths.mjs'

const dryRun = process.argv.includes('--dry-run')

const sources = new Set()
for (const book of loadKindleCatalog()) {
  if (!book.buildSpec) continue
  const spec = JSON.parse(readFileSync(join(REPO_ROOT, book.buildSpec), 'utf8'))
  for (const rel of spec.sources ?? []) {
    if (!rel.startsWith('content/site/')) continue
    const text = readFileSync(join(REPO_ROOT, rel), 'utf8')
    for (const m of text.matchAll(/<(?:ArticleImage|img)\s[^>]*src="(\/posts\/[^"]+)"/g)) sources.add(m[1])
  }
}

mkdirSync(join(REPO_ROOT, '.tmp'), { recursive: true })
const dir = mkdtempSync(join(REPO_ROOT, '.tmp', 'kindle-figure-'))
const ledger = {}
let failed = 0
let tooFew = 0
try {
  for (const src of [...sources].sort()) {
    const png = await figureToPng(src, dir)
    if (!png) { failed++; continue }
    const { width, words } = measureFigureText(png)
    const large = textHeight(words)
    if (large <= 0) { tooFew++; continue }
    ledger[src] = kindleFigureEm(width, large)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
console.log(`[measure-kindle-figures] 図 ${sources.size} 枚を対象 / 測れた ${Object.keys(ledger).length} / 文字が少なく測らない ${tooFew} / 取得・変換の失敗 ${failed}`)
if (sources.size === 0 || failed > sources.size / 2) {
  console.error('[measure-kindle-figures] 対象が無いか取得の失敗が半分を超えた（検査不成立）。台帳は書かない')
  process.exit(2)
}
if (!dryRun) writeFileSync(join(REPO_ROOT, KINDLE_FIGURE_WIDTH_PATH), `${JSON.stringify(ledger, null, 2)}\n`)
