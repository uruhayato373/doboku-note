/**
 * pdf-answer-break.mjs — note 特典・ココナラ納品の PDF で、問題と解答を別ページに分ける判定（magazine-to-pdf が使う）。
 * 2026-11-30 運営者の指摘「note 商品の PDF も問題と解答を別ページにするべき」。Kindle 版は kindle-answer-break.mjs。
 * PDF は 1 記事に問題と解答の組が複数あるので（予想問題 1・2 など）、組ごとに解答の見出しの前で改ページする。
 * 問題の見出しが無い記事（答案だけの事例集・口頭試験の想定問答）は分けない。
 */
import { plainText } from './kindle-answer-break.mjs'

/** 問題を出す見出し */
export const PDF_PROBLEM_H = /試験問題|予想問題(?!と模範)|問題文|再掲/
/** 答案の始まりの見出し（「設問構成と論述方針」は答えの方向が書いてあるので答案側） */
export const PDF_ANSWER_H = /前提条件|^設問\s*[（(]|設問構成|論述方針|答案構成|予想の根拠|模範解答|模範論文|模範答案|解答例|想定工事|[AB]\s*案/

/**
 * 見出し（h2）の並びから、改ページする位置と、その種類を返す（純粋）。
 * answer = 問題の後の最初の答案側の見出し／problem = 答案の後に出る次の問題の見出し
 */
export function pdfBreaks(h2Texts) {
  const out = []
  let state = 'none' // none → problem → answer
  h2Texts.forEach((text, index) => {
    // 「予想問題の模範解答」のように両方に当たる見出しは答案側として扱う
    if (PDF_ANSWER_H.test(text)) {
      if (state === 'problem') { out.push({ index, kind: 'answer' }); state = 'answer' }
    } else if (PDF_PROBLEM_H.test(text)) {
      if (state === 'answer') out.push({ index, kind: 'problem' })
      state = 'problem'
    }
  })
  return out
}

/** 帯の色を変える見出し（模範解答そのもの） */
const MODEL_H = /模範解答|模範論文|模範答案|解答例/
const H2 = /<h2(\s[^>]*)?>([\s\S]*?)<\/h2>/g

/** HTML の該当 h2 に class を付ける（答案の始まりは帯も変える。純粋） */
export function markPdfBreaks(html) {
  const heads = [...html.matchAll(H2)].map((m) => plainText(m[2]))
  const byIndex = new Map(pdfBreaks(heads).map((b) => [b.index, b.kind]))
  let n = -1
  return html.replace(H2, (all, attrs = '', inner) => {
    n++
    const kind = byIndex.get(n)
    const cls = [kind && 'page-top', (kind === 'answer' || MODEL_H.test(heads[n])) && 'answer-head'].filter(Boolean)
    return cls.length ? `<h2${attrs} class="${cls.join(' ')}">${inner}</h2>` : all
  })
}
