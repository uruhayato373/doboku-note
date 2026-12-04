/**
 * kindle-section-break.mjs — 大きな節の見出しを新しいページから始める判定（3 つのビルダーと check-kindle-format が共有）。
 * 2026-11-29 運営者の指摘: ページの途中から次の大きな節が始まると分かりにくい。
 *   front     はじめに: 大見出し（h1）が 2 つ以上あれば 2 つ目以降の h1、1 つだけなら 2 つ目以降の h2
 *   questions 択一の章: 2 問目以降の問題の見出し（問題 No.・Ⅰ-1-1 など）。解答は .ans の改ページで別ページ
 *   essay     記述式の章: 章の中の h1 と、想定工事・模範解答・模範論文・A案/B案・直前チェックの h2
 * 章の最初の見出し（章の題名）の直後の見出しには付けない（題名だけのページを作らない）。
 */
export const SECTION_BREAK_CSS = `
h1.sec-break, h2.sec-break, p.sec-break, .front h1.sec-break, .front h2.sec-break { break-before: page; page-break-before: always; }
/* 改ページで始まる見出しは上の余白を持たない。強制改ページの直後の上の余白はページの頭でも残り、
   解答（.ans。余白 0）のページと問題のページで頭の位置がずれる（2026-12-04 運営者の指摘） */
h1.sec-break, h2.sec-break, .front h1.sec-break, .front h2.sec-break, h2.ans-break { margin-top: 0; }
/* 1〜2 行だけ次のページへはみ出すのを減らす（2026-11-29 運営者の指摘）。選択肢の一覧・要点の枠は途中で分けず、
   見出しの直後では分けない。端末と文字の大きさで改ページ位置は変わるので、完全には防げない */
ol.opts, .exampoint { break-inside: avoid; page-break-inside: avoid; }
li { break-inside: avoid; page-break-inside: avoid; }
li:last-child { break-before: avoid; page-break-before: avoid; }
h1, h2, h3, .ans-head, .ep-head { break-after: avoid; page-break-after: avoid; }
p, li { orphans: 3; widows: 3; }
`

const QUESTION = /^(問題|問\s*\d|第\s*\d+\s*問|[ⅠⅡⅢIV]+\s*[-－‐]\s*\d|演習\s*\d)/
const ESSAY_SECTION = /^(想定工事|フル模範解答|模範解答|模範論文|[ABＡＢ]\s*案|直前チェック)/
const HEAD = /<h([12])(\s[^>]*)?>([\s\S]*?)<\/h\1>/g

const label = (inner) => inner.split('<')[0].trim()

/** 新しいページから始める見出しの番号（HEAD の並びの何番目か。純粋） */
export function sectionBreakIndexes(heads, kind) {
  if (kind === 'front') {
    const level = heads.filter((h) => h.level === 1).length >= 2 ? 1 : 2
    return heads.map((h, i) => (h.level === level ? i : -1)).filter((i) => i >= 0).slice(1)
  }
  const out = []
  heads.forEach((h, i) => {
    // 章の題名（0 番目）と、その直後の見出し（1 番目）はページを分けない
    if (i < 2) return
    if (kind === 'questions' ? h.level === 2 && QUESTION.test(h.text) : h.level === 1 || ESSAY_SECTION.test(h.text)) out.push(i)
  })
  return out
}

/** 次の問題の群の見出し（「4群 …」の段落）。改ページは問題番号でなく、この段落から始める */
const GROUP_THEN_QUESTION = /<p>(\s*\d+群[^<]*)<\/p>(\s*)<h2([^>]*?) class="sec-break"([^>]*)>/g
const GROUPED = /<p class="sec-break">[^<]*<\/p>\s*$/

/** XHTML の該当する見出しに class="sec-break" を足す（付いていれば何もしない。純粋） */
export function markSectionBreaks(html, kind) {
  const heads = [...html.matchAll(HEAD)].map((m) => ({ level: Number(m[1]), attrs: m[2] ?? '', text: label(m[3]) }))
  const marks = new Set(sectionBreakIndexes(heads, kind))
  let n = -1
  const marked = html.replace(HEAD, (all, level, attrs = '', inner, offset, source) => {
    n++
    if (!marks.has(n) || /\b(sec-break|ans-break)\b/.test(attrs) || GROUPED.test(source.slice(0, offset))) return all
    const cls = /class="([^"]*)"/.exec(attrs)
    const next = cls ? attrs.replace(cls[0], `class="${cls[1]} sec-break"`) : `${attrs} class="sec-break"`
    return `<h${level}${next}>${inner}</h${level}>`
  })
  return kind === 'questions' ? marked.replace(GROUP_THEN_QUESTION, '<p class="sec-break">$1</p>$2<h2$3$4>') : marked
}
