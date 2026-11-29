/**
 * kindle-answer-break.mjs — 記述式の章で、問題のすぐ後に模範解答が見えないようにする改ページの判定（ビルダーと check-kindle-format が共有）。
 * 2026-11-29 運営者の指摘「模範解答は問題と回答が別のページにしておかないと一気に見えてしまう」。
 * 択一は別ファイルか .ans の改ページで分けてある（check-kindle-format の R3）。記述式は章の中で問題と答案が続くので、
 * 問題の見出しの後に来る最初の答案側の見出し（h2）を改ページで始める。
 */

/** 問題を出す見出し（建設部門の「試験問題（…）」・経験記述の「問題1（試験問題・再掲）」） */
export const PROBLEM_H2 = /試験問題|問題文|再掲/
/** 答案側の見出し（論述方針・模範解答・想定工事の答案・解答） */
export const ANSWER_H2 = /設問構成|論述方針|答案構成|模範解答|模範論文|模範答案|想定工事|解答/

/** 見出しの並びから、改ページで始めるべき h2 の位置を返す（無ければ -1。純粋） */
export function answerBreakIndex(h2Texts) {
  const p = h2Texts.findIndex((t) => PROBLEM_H2.test(t))
  if (p < 0) return -1
  return h2Texts.findIndex((t, i) => i > p && !PROBLEM_H2.test(t) && ANSWER_H2.test(t))
}

const H2 = /<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/g
/** 見出しの中のタグを外した文字（判定と報告に使うだけで、HTML へは戻さない）。入れ子で残らないよう変わらなくなるまで外す */
export function plainText(html) {
  let out = html
  for (let prev = ''; prev !== out;) { prev = out; out = out.replace(/<[^>]*>/g, '') }
  return out.replace(/[<>]/g, '')
}

/** XHTML の該当 h2 に class="ans-break" を付ける（純粋） */
export function markAnswerBreak(html) {
  const heads = [...html.matchAll(H2)]
  const idx = answerBreakIndex(heads.map((m) => plainText(m[2])))
  if (idx < 0) return html
  let n = -1
  return html.replace(H2, (all, attrs = '', inner) => {
    n++
    if (n !== idx) return all
    const cls = /class="([^"]*)"/.exec(attrs)
    const nextAttrs = cls ? attrs.replace(cls[0], `class="${cls[1]} ans-break"`) : `${attrs} class="ans-break"`
    return `<h2${nextAttrs}>${inner}</h2>`
  })
}

/** 章に問題の見出しがあって、答案側の h2 に ans-break が付いていなければ説明を返す（無ければ null。純粋） */
export function answerBreakMissing(html) {
  const heads = [...html.matchAll(H2)]
  const idx = answerBreakIndex(heads.map((m) => plainText(m[2])))
  if (idx < 0) return null
  return /\bans-break\b/.test(heads[idx][1] ?? '') ? null : `「${plainText(heads[idx][2]).trim()}」が改ページで始まっていない（問題の直後に答案が見える）`
}
