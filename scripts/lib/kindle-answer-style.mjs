/**
 * kindle-answer-style.mjs — 解答の見出しと要点の枠の形（択一のビルダー 2 つと check-kindle-format が共有）。
 * 2026-11-29 運営者の指摘: 解答・解説は 1 本の見出しにまとめ、要点は解説と違う形にする。
 * 解答は「解答・解説＋正答番号」の緑の帯、要点は「覚えるポイント」の黄土色の枠。白黒の端末でも形で見分ける。
 */
export const ANSWER_CSS = `
.ans { background: none; border: 0; padding: 0; }
.ans-head { background: #2f7a3e; color: #ffffff; padding: 0.45em 0.7em; margin: 0 0 0.8em; }
.ah-label { font-weight: bold; margin-right: 1em; }
.ah-ans { background: #ffffff; color: #1e5a2c; font-weight: bold; padding: 0 0.6em; }
.exampoint { background: #fffaf0; border: 2px solid #c98a00; border-radius: 0; padding: 0 0 0.3em; margin-top: 1.2em; }
.ep-title { background: #c98a00; color: #ffffff; font-weight: bold; margin: 0 0 0.5em; padding: 0.25em 0.7em; }
.exampoint .ep-head { padding: 0 0.7em; font-weight: bold; }
.exampoint ul { padding-right: 0.7em; }
.ep-title { break-after: avoid; page-break-after: avoid; }
`

/** 解答の帯（label は「正答　5」「正解　(3)」。無ければ見出しだけ。純粋） */
export const answerHead = (label = '') =>
  `<p class="ans-head"><span class="ah-label">解答・解説</span>${label ? `<span class="ah-ans">${label}</span>` : ''}</p>`

/** 解答の見出しと正答の行を 1 本にまとめ、要点の枠に「覚えるポイント」を付ける（XHTML・二度掛けても同じ。純粋） */
export function styleAnswers(html) {
  return html
    .replace(/<p class="ans-head"><strong>解答・解説<\/strong><\/p>(?:\s*<p><strong>(正答|正解)[：:]\s*([^<]*)<\/strong><\/p>)?/g,
      (_, kind, value) => answerHead(kind ? `${kind}　${value.trim()}` : ''))
    .replace(/<p class="ep-head"><strong>要点<\/strong>[　 ]*([\s\S]*?)<\/p>/g,
      (_, text) => `<p class="ep-title">覚えるポイント</p>${text.trim() ? `<p class="ep-head">${text.trim()}</p>` : ''}`)
}
