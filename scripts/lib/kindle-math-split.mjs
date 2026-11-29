/**
 * kindle-math-split.mjs — 長い数式を区切りの記号で分け、画面の右端で切れずに折り返せるようにする。
 * MathML は 1 つの式の中で折り返さない（2026-11-29 ページ画像の点検で 25 ページが右端で切れていた）。
 * 分けるのは括弧と環境の外の関係記号（= ≈ ⇒ ≤ ≥ など）。それでも長い項は + − で分ける。
 */
const RELATIONS = ['=', '\\approx', '\\Rightarrow', '\\Longrightarrow', '\\simeq', '\\fallingdotseq', '\\leq', '\\geq', '\\le', '\\ge', '\\leqq', '\\geqq', '<', '>', '\\to']
const SUMS = ['+', '-', '\\pm']
const LONG = 28

/** 画面に出る文字数の目安（命令名と波括弧を除く） */
export const texLength = (tex) => tex.replace(/\\(frac|sqrt|left|right|mathrm|text|displaystyle|,|;|!|quad)/g, '').replace(/\\[a-zA-Z]+/g, 'x').replace(/[{}\s^_&]/g, '').length

/** 括弧の外にある記号の前で分ける（純粋） */
function splitAt(tex, ops) {
  const parts = []
  let depth = 0
  let start = 0
  for (let i = 0; i < tex.length;) {
    const cmd = /^\\[a-zA-Z]+/.exec(tex.slice(i))
    const token = cmd ? cmd[0] : tex[i] === '\\' ? tex.slice(i, i + 2) : tex[i]
    if (token === '{' || token === '(' || token === '[' || token === '\\left') depth++
    else if (token === '}' || token === ')' || token === ']' || token === '\\right') depth--
    // \left( や \right) の括弧は上の \left / \right で数えたので読み飛ばす
    if (token === '\\left' || token === '\\right') { i += token.length + 1; continue }
    if (depth === 0 && ops.includes(token) && tex.slice(start, i).trim() && !/[\^_{]\s*$/.test(tex.slice(0, i))) {
      parts.push(tex.slice(start, i).trim())
      start = i
    }
    i += token.length
  }
  parts.push(tex.slice(start).trim())
  return parts
}

/** 長い数式を折り返せる並びに分ける。短い式と環境（\begin）は分けない（純粋） */
export function splitTex(tex) {
  if (texLength(tex) <= LONG || /\\begin|\\\\|&/.test(tex)) return [tex.trim()]
  return splitAt(tex.trim(), RELATIONS).flatMap((p) => (texLength(p) > LONG ? splitAt(p, SUMS) : [p])).filter(Boolean)
}
