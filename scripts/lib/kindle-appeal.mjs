/**
 * kindle-appeal.mjs — 記述式の章の冒頭にある「こんな人のための〜」「この〜でわかること」の箇条書きを章から抜き出し、
 * 本の冒頭（はじめにの次）の 1 ページにまとめる（2026-11-29 運営者の指示「冒頭に持っていきサンプルで見せ、買いたい人に訴求する」）。
 * Amazon の無料サンプルは本の先頭から読めるので、各章に散らばっていると買う前に見えない。
 * note 専用の項目（PDF 付き・マガジン・note）は Kindle に無いので落とす。
 */

/** 抜き出す見出し（太字の 1 行）。kind は forWhom（対象読者）か learn（わかること） */
const HEADS = [
  { kind: 'forWhom', re: /^\*\*こんな(人|方)[^*]*\*\*\s*$/ },
  { kind: 'learn', re: /^\*\*(この(章|記事|本|書)|本章)で(わかる|分かる)こと\*\*\s*$/ },
]
/** Kindle に無いもの（note の PDF 添付・マガジン・note への誘導） */
const NOTE_ONLY = /PDF|マガジン|note/i

/**
 * 章の Markdown から訴求の箇条書きを抜き出す（純粋）。
 * @returns {{ md: string, forWhom: string[], learn: string[] }} md は抜いた後の本文、配列は「- 」を外した項目
 */
export function takeAppeal(md) {
  const lines = md.split('\n')
  const out = { forWhom: [], learn: [] }
  const kept = []
  for (let i = 0; i < lines.length; i++) {
    const head = HEADS.find((h) => h.re.test(lines[i].trim()))
    if (!head) { kept.push(lines[i]); continue }
    let j = i + 1
    while (j < lines.length && lines[j].trim() === '') j++
    if (j >= lines.length || !/^\s*[-*] /.test(lines[j])) { kept.push(lines[i]); continue }
    while (j < lines.length && /^\s*[-*] /.test(lines[j])) {
      const item = lines[j].replace(/^\s*[-*] /, '').trim().replace(/記事/g, '章')
      if (!NOTE_ONLY.test(item)) out[head.kind].push(item)
      j++
    }
    i = j - 1
  }
  return { md: kept.join('\n').replace(/\n{3,}/g, '\n\n'), ...out }
}

/**
 * 本の冒頭に置く「この本でわかること」の Markdown（純粋）。どの章にも項目が無ければ null。
 * @param {{ label: string, forWhom: string[], learn: string[] }[]} chapters
 * @param {string[]} [bookForWhom] 本全体の対象読者（spec.forWhom）
 * @param {string[]} [bookLearn] 本全体でわかること（spec.learn）。指定すると章ごとの項目は載せず、本全体の 1 ページにする
 *   （複数年度の本は、章の「この年度を受験する方」の項目が本全体に合わない）
 */
export function appealPageMd(chapters, bookForWhom = [], bookLearn = []) {
  if (bookLearn.length) {
    const list = (title, items) => (items.length ? [`**${title}**`, '', ...items.map((t) => `- ${t}`), ''] : [])
    return ['# この本でわかること', '', ...list('こんな人に', bookForWhom), ...list('この本でわかること', bookLearn)].join('\n')
  }
  const withItems = chapters.filter((c) => c.forWhom.length || c.learn.length)
  if (!withItems.length) return null
  const parts = ['# この本でわかること', '', '各章の対象と内容です。気になる章から読めます。', '']
  // 章に「こんな人」の無い原稿の本は、spec の forWhom を本全体の対象として先頭に出す
  if (bookForWhom.length) parts.push('**こんな人に**', '', ...bookForWhom.map((t) => `- ${t}`), '')
  chapters.forEach((c, i) => {
    if (!c.forWhom.length && !c.learn.length) return
    parts.push(`## 第${i + 1}章　${c.label}`, '')
    if (c.forWhom.length) parts.push('**こんな人に**', '', ...c.forWhom.map((t) => `- ${t}`), '')
    if (c.learn.length) parts.push('**この章でわかること**', '', ...c.learn.map((t) => `- ${t}`), '')
  })
  return parts.join('\n')
}
