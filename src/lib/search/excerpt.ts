/**
 * 検索結果の抜粋の先頭を整える。Pagefind は一致した語の前後を文の途中から切り出すので、
 * 「。」「）」「-7 」「〜1.45」のような前の文の残りから始まることがある。残りだけを落とし、本文の語は変えない。
 */
const CLOSING = /^[^（(「『【〔［[<\s]{0,8}[）)」』】〕］\]][\s。．.、，,・）)」』】〕］\]→]*/u;
const SYMBOL = /^[\s。．.、，,・：:；;／/→←〜～\-−–—…？！?!＝=＋+×）)」』】〕］\]]+/u;
/** 記号に直接つながる数字・単位（条番号や範囲の後ろ半分）。単独では意味が変わる */
const TAIL = /^[0-9A-Za-z.,²³%‰〜～\-−–]+(?=[\s。．、，）)<])[\s。．.、，]*/u;
/** タグの外に文字か数字がある */
const HAS_TEXT = /(?:^|>)[^<]*[\p{L}\p{N}]/u;

export function trimExcerpt(html: string): string {
  let s = html.replace(CLOSING, '');
  const cut = s.replace(SYMBOL, '');
  if (cut !== s) s = /[\s]$/u.test(s.slice(0, s.length - cut.length)) ? cut : cut.replace(TAIL, '').replace(SYMBOL, '');
  // 全部が記号だった・一致した語まで消えるときは元のまま返す
  return HAS_TEXT.test(s) ? s : html;
}
