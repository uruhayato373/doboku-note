#!/usr/bin/env node
// EPUB 書式インバリアント検査（全 Kindle シリーズ共通・読み取り専用）
//
// なぜ必要か:
//   A シリーズで決めた書式ルール（本文の可読性・章の改ページ・解答のネタバレ改ページ）は
//   各ビルダー（build-takuitsu-reconstruct.mjs / build-pe1-kindle.mjs）に別々の CSS/構造として
//   コピー実装されており、共有 SSOT も検査も無い（h2 が 1.2em→1.15em に微ドリフト等）。
//   epubcheck は EPUB 仕様の妥当性しか見ず、ハウスルールは検査しない。
//
// 重要な設計判断:
//   A と D は「解答を別ページにする」を別方式で実現する。
//     A = 問題と解答を別 XHTML ファイル（cNN-qNNN.xhtml / cNN-qNNNa.xhtml）に分割（構造的改ページ）
//     D = 1ページ内で .ans に break-before:page（CSS 改ページ）
//   よって「.ans に break-before があるか」という CSS 文字列検査は A を誤検知する。
//   本検査は CSS ではなく UX 不変条件（outcome）を判定する。
//
// 検査する不変条件:
//   R1 可読性     : style.css の body に font-family と line-height >= 1.5
//   R2 章の分離   : 各章が改ページ境界で始まる（章が別 spine ファイル or 見出しに break-before:page）
//   R7 共通の見た目: 見出しの帯・解答の見出しと要点の形・分けない指定・縦長の図の幅・原稿の書き方（# / 表 / MDX / コールアウト / note 向けの言い回し）の残り
//   R6 節の区切り : はじめに・章の大きな節の見出しが改ページで始まる（kindle-section-break）
//   R5 サンプルの訴求: 扉・出典の次のページ（p-guide / p-front / p-intro の順）に「こんな人」「わかること」がある
//   R3 解答の分離 : 択一問題集では解答が改ページ境界で始まる。記述式は問題の見出しのある章で、答案側の最初の h2 が改ページ（h2.ans-break）で始まる。
//
// 使い方:
//   node scripts/checks/check-kindle-format.mjs                       # scripts/kindle-dist/*.epub を全検査（手元に無ければ npm run asset-hydrate -- --group kindle-dist）
//   node scripts/checks/check-kindle-format.mjs .tmp/kindle-d-02/*.epub  # 指定 EPUB を検査（ビルド直後の入稿前チェック）
//
// 終了コード: 全 PASS=0 / 1つでも FAIL=1

import { execFileSync } from 'node:child_process'
import { readdirSync, existsSync } from 'node:fs'
import { join, basename } from 'node:path'
import { KINDLE_DIST_DIR, loadKindleCatalog } from '../lib/kindle-catalog.mjs'
import { answerBreakMissing, plainText } from '../lib/kindle-answer-break.mjs'
import { markSectionBreaks } from '../lib/kindle-section-break.mjs'
import { figureWidthPercent } from '../lib/kindle-figure.mjs'

const MIN_LINE_HEIGHT = 1.5

function listEntries(epub) {
  return execFileSync('unzip', ['-Z1', epub], { encoding: 'utf8' })
    .split('\n').map((s) => s.trim()).filter(Boolean)
}
function readEntry(epub, name) {
  try {
    return execFileSync('unzip', ['-p', epub, name], {
      encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    })
  } catch {
    return ''
  }
}

function readEntryBuffer(epub, name) {
  try {
    return execFileSync('unzip', ['-p', epub, name], { maxBuffer: 64 * 1024 * 1024 })
  } catch {
    return null
  }
}

/** JPEG の 高さ/幅（読めなければ null） */
function jpegRatio(buf) {
  for (let i = 2; buf && i + 9 < buf.length;) {
    if (buf[i] !== 0xff) { i++; continue }
    if (buf[i + 1] >= 0xc0 && buf[i + 1] <= 0xc3) return buf.readUInt16BE(i + 5) / buf.readUInt16BE(i + 7)
    i += 2 + buf.readUInt16BE(i + 2)
  }
  return null
}

function checkEpub(epub) {
  const fails = []
  const entries = listEntries(epub)
  const cssName = entries.find((e) => /\/style\.css$/.test(e) || /(^|\/)style\.css$/.test(e))
  const xhtmls = entries.filter((e) => /\.xhtml$/.test(e))
  const css = cssName ? readEntry(epub, cssName) : ''

  // --- R1 可読性 --------------------------------------------------------
  if (!css) {
    fails.push('R1: style.css が見つからない')
  } else {
    const bodyRule = (css.match(/body\s*\{([^}]*)\}/i) || [, ''])[1]
    if (!/font-family\s*:/.test(bodyRule)) fails.push('R1: body に font-family 指定が無い')
    const lh = parseFloat((bodyRule.match(/line-height\s*:\s*([\d.]+)/i) || [])[1])
    if (!(lh >= MIN_LINE_HEIGHT)) {
      fails.push(`R1: body の line-height が ${isNaN(lh) ? '未指定' : lh}（>= ${MIN_LINE_HEIGHT} 必須）`)
    }
  }

  const hasBreakBefore = /break-before\s*:\s*page|page-break-before\s*:\s*always/i.test(css)
  // 解答/章コンテナ名（A=別ファイル方式では空、D=インライン方式で使う）
  const ansClassBreaks = /\.ans\b[^{]*\{[^}]*(break-before\s*:\s*page|page-break-before\s*:\s*always)/i.test(css)
  const h2Breaks = /h2\b[^{]*\{[^}]*(break-before\s*:\s*page|page-break-before\s*:\s*always)/i.test(css)

  // 別ファイル方式の検出（A スタイル）
  const answerFiles = xhtmls.filter((e) => /q\d+a\.xhtml$/i.test(basename(e)))
  const chapterFiles = xhtmls.filter((e) => /(^|\/)(chap|chapter)[-_]?\d+\.xhtml$/i.test(e))
  const questionFiles = xhtmls.filter((e) => /q\d+\.xhtml$/i.test(basename(e)) && !/q\d+a\.xhtml$/i.test(basename(e)))

  // --- R2 章の分離 ------------------------------------------------------
  const chapterSeparated = chapterFiles.length > 0 || h2Breaks
  if (!chapterSeparated) {
    fails.push('R2: 章が改ページ境界で始まっていない（章別 spine も h2 の break-before:page も無い）')
  }

  // --- R4 選択肢の連番（loose list 崩れ検出）----------------------------
  // 原稿が選択肢間に空行を挟む loose list のとき、パーサーが各選択肢を別 <ol> にすると
  // 番号が毎回 1 にリセットされ全選択肢が「1.」表示になる（epubcheck は通る沈黙バグ）。
  // 症状＝単一 <li> の <ol class="opts"> が連続する。正常時はこの連鎖は起きない。
  const optRun = /(?:<ol class="opts"><li>[^<]*<\/li><\/ol>\s*){4,}/
  for (const e of xhtmls) {
    if (optRun.test(readEntry(epub, e))) {
      fails.push(`R4: ${basename(e)} で単一項目の <ol class="opts"> が連続（選択肢番号が全て「1.」にリセットされる loose list 崩れ）`)
      break
    }
  }

  // --- R3 解答の分離（ネタバレ防止）-------------------------------------
  let answerSeparated = false
  let mode = ''
  const essayChapters = questionFiles.length === 0 && chapterFiles.length > 0 && chapterFiles.every((e) =>
    /class="essay"/.test(readEntry(epub, e)))
  if (essayChapters) {
    // 問題の見出しがある章は、答案側の最初の見出しを改ページで始める（2026-11-29 運営者の指摘）
    const missing = chapterFiles.map((e) => [e, answerBreakMissing(readEntry(epub, e))]).filter(([, m]) => m)
    if (missing.length && !/h2\.ans-break\s*\{[^}]*break-before:\s*page/.test(css)) fails.push('R3: style.css に h2.ans-break の改ページが無い')
    for (const [e, m] of missing) fails.push(`R3: ${basename(e)} ${m}`)
    answerSeparated = missing.length === 0
    mode = '記述式（問題のある章は答案側の見出しを改ページで始める）'
  } else if (answerFiles.length > 0) {
    // A 方式: 問題数と解答ファイル数が概ね一致していれば構造的に分離
    answerSeparated = true
    mode = `別ファイル方式（解答 ${answerFiles.length} / 問題 ${questionFiles.length}）`
    if (questionFiles.length > 0 && answerFiles.length < questionFiles.length) {
      fails.push(`R3: 解答ファイル数(${answerFiles.length}) < 問題ファイル数(${questionFiles.length}) — 一部の解答が同ページに残っている疑い`)
      answerSeparated = false
    }
  } else if (ansClassBreaks) {
    // D 方式: .ans に break-before:page、かつ本文で .ans を実使用
    const usesAns = xhtmls.some((e) => /class="ans"|class="[^"]*\bans\b/.test(readEntry(epub, e)))
    answerSeparated = usesAns
    mode = 'インライン方式（.ans break-before:page）'
    if (!usesAns) fails.push('R3: .ans に改ページ指定はあるが本文で .ans が使われていない')
  } else {
    fails.push('R3: 解答が改ページ境界で始まっていない（別 *a.xhtml も .ans break-before:page も無い＝ネタバレ懸念）')
  }

  // --- R7 共通の見た目と、原稿の書き方の残り ----------------------------------
  if (!/h1 \{ background: #[0-9A-Fa-f]{6}; color: #ffffff;/.test(css)) fails.push('R7: 見出しの色の帯が style.css に無い（kindle-heading-band）')
  if (!/ol\.opts, \.exampoint \{ break-inside: avoid/.test(css)) fails.push('R7: 選択肢の一覧・要点の枠を分けない指定が style.css に無い（kindle-section-break）')
  for (const e of xhtmls) {
    if (/nav\.xhtml$/.test(e)) continue
    const html = readEntry(epub, e)
    const text = plainText(html.replace(/<annotation[\s\S]*?<\/annotation>/g, ''))
    const raw = [[/(^|\n)\s*#{1,6} /, '見出しの記号 #'], [/\|\s*:?-{3,}:?\s*\|/, '表の記号 |---|'], [/\{\/\*|\*\/\}/, 'MDX の注記'], [/&lt;\/?div\b/, 'div のタグ'], [/```/, 'コードの囲みの記号 ```'], [/`[^`\n]+`/, 'インラインコードの記号 `'], [/\$[^$\n]*\\[a-zA-Z]+[^$\n]*\$/, '変換されていない数式 $…$'], [/&amp;(?:lt|gt|amp|quot|#\d+);/, '二重に変換した文字参照（&amp;lt; など）'], [/\[!\w+\]/, 'コールアウトの記号'], [/本記事|この記事|当記事|本マガジン|有料マガジン/, 'note 向けの言い回し']].find(([re]) => re.test(text))
    if (raw) { fails.push(`R7: ${basename(e)} に${raw[1]}が本文として残っている`); break }
    if (/<p class="ans-head"><strong>|<p class="ep-head"><strong>要点/.test(html)) { fails.push(`R7: ${basename(e)} の解答の見出し・要点の枠が旧い形（kindle-answer-style）`); break }
    // 縦長の図は幅の指定が要る（見出しだけ・図だけのページになる）
    for (const m of html.matchAll(/<img src="([^"]+\.jpg)"([^>]*?)\/>/g)) {
      if (/style=/.test(m[2])) continue
      const ratio = jpegRatio(readEntryBuffer(epub, `${e.slice(0, e.lastIndexOf('/') + 1)}${m[1]}`))
      if (ratio && figureWidthPercent(ratio)) { fails.push(`R7: ${basename(e)} の縦長の図 ${m[1]} に幅の指定が無い（kindle-figure）`); break }
    }
  }

  // --- R6 大きな節は新しいページから ------------------------------------------
  for (const e of xhtmls) {
    const html = readEntry(epub, e)
    const kind = /(^|\/)p-front\.xhtml$/.test(e) ? 'front' : /(^|\/)chap-\d+\.xhtml$/.test(e) ? (/class="essay"/.test(html) ? 'essay' : 'questions') : null
    if (kind && markSectionBreaks(html, kind) !== html) { fails.push(`R6: ${basename(e)} の大きな節の見出しが改ページで始まっていない`); break }
  }

  // --- R5 サンプルで中身が分かる -------------------------------------------
  // 扉・出典の次の本文ページ（無料サンプルに入る）に、対象読者と内容がある
  const early = ['p-guide', 'p-front', 'p-intro'].map((n) => entries.find((e) => e.endsWith(`/${n}.xhtml`) || e === `${n}.xhtml`)).find(Boolean)
  const earlyText = early ? plainText(readEntry(epub, early)) : ''
  if (!/こんな(人|方)/.test(earlyText) || !/わかること/.test(earlyText)) fails.push('R5: 冒頭（扉・出典の次）に「こんな人に」と「この本でわかること」が無い（無料サンプルで中身が分からない）')

  return { epub: basename(epub), fails, mode, hasBreakBefore }
}

// --- エントリポイント ---------------------------------------------------
const args = process.argv.slice(2)
let targets = args
if (targets.length === 0) {
  const dir = KINDLE_DIST_DIR
  // 台帳に載っている本の配布物だけを見る。台帳から外した巻（一度も出さずに消した s-01・s-02 など）の EPUB は
  // R2 に残っていて取り戻されるが、読者に届かないので検査の対象にしない（2026-12-09・新しい検査項目が s-02 で落ちた）
  const listed = new Set(loadKindleCatalog().map((b) => b.epub && basename(b.epub)).filter(Boolean))
  const all = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.epub')) : []
  const unlisted = all.filter((f) => !listed.has(f))
  if (unlisted.length) console.log(`[check-kindle-format] 台帳に無い EPUB ${unlisted.length} 冊は対象外: ${unlisted.join(' ')}`)
  targets = all.filter((f) => listed.has(f)).map((f) => join(dir, f))
}
targets = targets.filter((t) => existsSync(t))

if (targets.length === 0) {
  // **検査ゼロを PASS と呼ばない**（CLAUDE.md §9）。0 冊なら「壊れた EPUB が無い」ではなく
  // 「走査先が変わった / R2 から取り戻していない」を疑う。CI は quality:audit の前に
  // asset-hydrate --group kindle-dist で全冊を取り戻す（tests/kindle-dist-r2.test.mjs）。
  console.error(`✗ 検査不成立: 検査対象の EPUB が 1 冊も無い（走査先: ${args.length ? args.join(' ') : 'scripts/kindle-dist/（npm run asset-hydrate -- --group kindle-dist で取り戻す）'}）`)
  process.exit(2)
}

let failed = 0
for (const epub of targets.sort()) {
  const r = checkEpub(epub)
  if (r.fails.length === 0) {
    console.log(`✓ ${r.epub}  [${r.mode}]`)
  } else {
    failed++
    console.log(`✗ ${r.epub}`)
    for (const f of r.fails) console.log(`    - ${f}`)
  }
}
console.log(`\n[check-kindle-format] EPUB ${targets.length} 冊を実検査 / ${targets.length - failed}/${targets.length} PASS`)
process.exit(failed > 0 ? 1 : 0)
