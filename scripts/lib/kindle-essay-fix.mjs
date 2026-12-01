/**
 * kindle-essay-fix.mjs — 記述式の章を本にするときの直し（2026-12-01 運営者の指摘）。pure module。
 * 1. 試験問題の図を、設問の直後に差し込む（原稿は「図省略」の注記だけで図が無い）
 * 2. 解答の見出しの「約N字」を、本文の実際の字数に置き換える（手で書いた表示がずれる）
 */

const PLACEHOLDER = /^(（本設問には.*図が付されている。）|〔図.*省略〕|【(模式図|断面図|平面図)】|（(断面図|平面図)[^（）]*は、問題PDFの.*）)\s*$/
const BLOCK_END = /^(\*\*(I|II|III)-\d[^*]*\*\*|---|#{1,6}\s)/

export const figureToken = (i) => `KFIG${i}`

/**
 * 設問（`**II-2-1**` で始まる段落）の末尾に図の目印を入れ、図が無い旨の注記を消す。
 * @param {string} md
 * @param {{question: string, tokens: string[]}[]} figures
 * @returns {string} 設問が見つからなければ投げる（図の入れ漏れを黙って通さない）
 */
export function insertExamFigures(md, figures) {
  let lines = md.split('\n')
  for (const { question, tokens } of figures) {
    const start = lines.findIndex((l) => l.startsWith(`**${question}**`))
    if (start < 0) throw new Error(`図を入れる設問が原稿に無い: ${question}`)
    let end = start + 1
    while (end < lines.length && !BLOCK_END.test(lines[end])) end++
    const block = lines.slice(start, end).filter((l) => !PLACEHOLDER.test(l.trim()))
    while (block.length && block.at(-1).trim() === '') block.pop()
    lines = [...lines.slice(0, start), ...block, ...tokens.flatMap((t) => ['', t]), '', ...lines.slice(end)]
  }
  return lines.join('\n')
}

const COUNT = /約 ?[\d,]+ ?字/
/** 解答の字数（見出し記号・太字の記号・箇条書きの記号・空白を除く） */
export const answerLength = (lines) => [...lines.map((l) => l.replace(/^#{1,6}\s+|^\s*[-*] |^>\s?/, '')).join('').replace(/\*\*|`|\s/g, '')].length
const comma = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')

/**
 * 「約N字」を直す（純粋）。
 * - 見出し: 同じか上の階層の見出し・区切り線までの本文を数えて、10 字単位の実際の字数にする。
 *   本文が小見出しだけのまとめの見出し（100 字未満）は字数の表示を外す
 * - 「答案用紙3枚以内・約1,570字」の形: 後ろの字数を外す（答案用紙の枚数と上限の字数は残す）
 */
export function fixCharCounts(md) {
  const lines = md.split('\n')
  return lines.map((line, i) => {
    if (!COUNT.test(line)) return line
    const heading = /^(#{2,6})\s/.exec(line)
    if (!heading) return line.replace(/(答案用紙 ?\d ?枚以内)・各?約 ?[\d,]+ ?字/g, '$1')
    const body = []
    for (let k = i + 1; k < lines.length; k++) {
      const next = /^(#{1,6})\s/.exec(lines[k])
      if ((next && next[1].length <= heading[1].length) || /^---\s*$/.test(lines[k])) break
      body.push(lines[k])
    }
    const length = answerLength(body.filter((l) => !/^#{1,6}\s/.test(l)))
    if (length < 100 || body.some((l) => /^#{1,6}\s/.test(l) && COUNT.test(l))) return line.replace(/（[^（）]*約 ?[\d,]+ ?字[^（）]*）/, '')
    return line.replace(COUNT, `約${comma(Math.round(length / 10) * 10)}字`)
  }).join('\n')
}

/**
 * 導入の行と、それに続く箇条書きを塊で落とす（純粋）。導入の行だけを落とすと、何の一覧か分からない箇条書きが残る。
 * @param {string} md
 * @param {string[]} patterns 導入の行に一致する正規表現
 */
export function dropBlocks(md, patterns) {
  const res = patterns.map((p) => new RegExp(p))
  const lines = md.split('\n')
  const out = []
  for (let i = 0; i < lines.length; i++) {
    if (!res.some((r) => r.test(lines[i]))) { out.push(lines[i]); continue }
    let j = i + 1
    while (j < lines.length && lines[j].trim() === '') j++
    while (j < lines.length && /^\s*[-*] /.test(lines[j])) j++
    i = j - 1
  }
  return out.join('\n')
}
