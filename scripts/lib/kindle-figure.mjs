/**
 * kindle-figure.mjs — 択一の図を、見出しだけのページや図だけのページが出にくい大きさと位置にする。
 * 2026-11-29 運営者の指摘: 縦長の図が画面いっぱいになり、問題番号の見出しだけのページと図だけのページに分かれた。
 */

/** 本文の文字の大きさに合わせた表示幅の台帳（measure-kindle-figures が書く） */
export const KINDLE_FIGURE_WIDTH_PATH = 'content/kindle/figure-width.json'
/** 図の中の大きい文字を本文の何倍にするか。サイトと同じ 1.3 倍は太字の図で大きく見えたので本文と同じにする（2026-11-29 運営者の指摘） */
const TEXT_SCALE = 1
/** 縮めすぎない下限（em）。本文の幅はおよそ 33em */
const MIN_EM = 10

/** 文字として数える読み取り（日本語・数字・2 字以上の英字）。線や矢印を大きな文字と読み違えるのを除く */
const isText = (t) => (/[0-9ぁ-んァ-ヶ一-龠]|[A-Za-z]{2}/.test(t)) && !/^[ー一|\\/_.\-()[\]~=]+$/.test(t) && !/^[ilI|!1]+$/.test(t)

/** 読み取った単語の高さの、上から 4 分の 1 の値（px）。文字が 2 つ未満なら 0（純粋） */
export function textHeight(words) {
  const heights = words.filter((w) => isText(w.text)).map((w) => w.height).sort((a, b) => a - b)
  return heights.length < 2 ? 0 : heights[Math.floor((heights.length - 1) * 0.75)]
}

/** 図の幅(px) と大きい文字の高さ(px) から、表示幅（em・小数 1 桁）を返す（純粋） */
export const kindleFigureEm = (width, large) => Math.max(MIN_EM, Math.round((width * TEXT_SCALE * 10) / large) / 10)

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
 * @param {Map<string, number>} [ems] img の src → 文字の大きさに合わせた幅（em）
 */
export function fitFigures(html, ratios, ems = new Map()) {
  // 見出しの直後の図は、問題文の最初の段落の後ろへ移す（図だけを読まされないように）
  const moved = html.replace(/(<h2[^>]*>[^<]*<\/h2>\s*)(<div class="fig">(?:(?!<\/div>)[\s\S])*<\/div>\s*)(<p>(?:(?!<\/p>)[\s\S])*<\/p>\s*)/g, '$1$3$2')
  return moved.replace(/<img src="([^"]+)"([^>]*?)\/>/g, (all, src, rest) => {
    if (/style=/.test(rest)) return all
    const percent = figureWidthPercent(ratios.get(src))
    const em = ems.get(src)
    // 文字を測れた図は em で（読者の文字の大きさに追従）。本文の幅と、縦長の上限は超えない
    if (em) return `<img src="${src}"${rest} style="width:${em}em;max-width:${percent ?? 100}%"/>`
    return percent ? `<img src="${src}"${rest} style="width:${percent}%"/>` : all
  })
}
