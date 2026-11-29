/**
 * kindle-figure.mjs — 択一の図を、見出しだけのページや図だけのページが出にくい大きさと位置にする。
 * 2026-11-29 運営者の指摘: 縦長の図が画面いっぱいになり、問題番号の見出しだけのページと図だけのページに分かれた。
 */

/** 幅 100% のとき高さが画面の約半分を超える縦長の図（高さ/幅）の境目 */
export const TALL_RATIO = 0.75
const MIN_WIDTH = 45

/** 高さ/幅 の比から、図の幅（%）を返す。縦長でなければ null（純粋） */
export function figureWidthPercent(ratio) {
  if (!(ratio > TALL_RATIO)) return null
  return Math.max(MIN_WIDTH, Math.round((TALL_RATIO / ratio) * 100))
}

/**
 * XHTML の図の大きさと位置を整える（純粋）。
 * @param {string} html
 * @param {Map<string, number>} ratios img の src → 高さ/幅
 */
export function fitFigures(html, ratios) {
  // 見出しの直後の図は、問題文の最初の段落の後ろへ移す（図だけを読まされないように）
  const moved = html.replace(/(<h2[^>]*>[^<]*<\/h2>\s*)(<div class="fig">(?:(?!<\/div>)[\s\S])*<\/div>\s*)(<p>(?:(?!<\/p>)[\s\S])*<\/p>\s*)/g, '$1$3$2')
  return moved.replace(/<img src="([^"]+)"([^>]*?)\/>/g, (all, src, rest) => {
    const width = figureWidthPercent(ratios.get(src))
    return width && !/style=/.test(rest) ? `<img src="${src}"${rest} style="width:${width}%"/>` : all
  })
}
