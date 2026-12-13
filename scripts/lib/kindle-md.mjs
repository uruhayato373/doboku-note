// Kindle 用の最小 markdown → XHTML レンダラ（択一 build-pe1-kindle と essay build-essay-kindle で共有）。
// 見出し(h1-h3)・段落・箇条書き(ul)・番号リスト(ol.opts)・表・引用・水平線・太字に対応。
// 選択肢の loose list（項目間に空行）で <ol> が分断され番号がリセットされる沈黙バグを、
// 空行の先読み（次の非空行が同種リストなら閉じない）で回避する。
import { xesc } from './epub-writer.mjs'

// `〇〇` は note 原稿で「自分の現場の値に差し替える箇所」を示す。記号のまま印字すると文字化けに見えるため
// 点線の下線（.fill・CSS は各ビルダー）で示す（2026-09-23 i/j 系 QA で i-01 554 箇所・i-11 848 箇所を検出）。
// 原稿の書き方は `〇〇`・【〇〇】（2026-09-24 DN-0277 で統一）・素の 〇〇 が混在するので、どれも下線にする
// （2026-09-28 QA: 素の 〇〇 と【〇〇】が j-13/j-14/j-15 などで 1,700 箇所以上印字されていた）。
export const inlineMd = (s) => xesc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+?)`/g, '<span class="fill">$1</span>')
  .replace(/【([^】<]*[〇◯][^】<]*)】/g, '<span class="fill">$1</span>')
  .replace(/(<span class="fill">[^<]*<\/span>)|[〇◯]+/g, (m, span) => span || `<span class="fill">${m}</span>`)
  // note 原稿の単位表記 m<sup>3</sup> は xesc で文字列化されるので、sup/sub だけ実タグに戻す（i/j 系で 280 箇所）
  .replace(/&lt;(sup|sub)&gt;(.+?)&lt;\/\1&gt;/g, '<$1>$2</$1>')

export function mdToXhtml(text) {
  const lines = text.split('\n')
  const html = []
  let para = []
  let ul = []
  let ol = []
  let olStart = 1 // 現在の <ol> の最初の項目の番号（原稿の番号をそのまま引き継ぐ）
  let table = []
  const flushP = () => { if (para.length) { html.push(`<p>${para.map(inlineMd).join('<br/>')}</p>`); para = [] } }
  const flushUl = () => { if (ul.length) { html.push(`<ul>${ul.map((t) => `<li>${inlineMd(t)}</li>`).join('')}</ul>`); ul = [] } }
  const flushOl = () => { if (ol.length) { html.push(`<ol class="opts"${olStart !== 1 ? ` start="${olStart}"` : ''}>${ol.map((t) => `<li>${inlineMd(t)}</li>`).join('')}</ol>`); ol = [] } }
  const flushTable = () => {
    if (!table.length) return
    const rows = table
      .filter((r) => !/^\|[\s:-]+\|/.test(r))
      .filter((r) => !/^[|\s:-]+$/.test(r))
      .map((r) => r.replace(/^\||\|$/g, '').split('|').map((c) => `<td>${inlineMd(c.trim())}</td>`).join(''))
      .map((cells) => `<tr>${cells}</tr>`)
    html.push(`<table class="tbl">${rows.join('')}</table>`)
    table = []
  }
  const flush = () => { flushP(); flushUl(); flushOl(); flushTable() }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const line = raw.replace(/\s+$/, '')
    if (!line.trim()) {
      // 空行: 段落・表は閉じる。ただしリスト(ol/ul)は次の非空行が同種リストの続きなら
      // 閉じない。原稿は選択肢間に空行を挟む loose list で、閉じると各項目が別 <ol> 化し
      // 番号が毎回 1 にリセットされる（全選択肢が「1.」表示になる実害を QA で検出）。
      const next = lines.slice(i + 1).map((l) => l.replace(/\s+$/, '')).find((l) => l.trim())
      flushP(); flushTable()
      if (!(next && /^\d+\.\s/.test(next))) flushOl()
      if (!(next && /^- /.test(next))) flushUl()
    }
    else if (/^\d+$/.test(line.trim())) { flush(); html.push(line.trim()) } // トークン単独行
    else if (/^#{4,6} /.test(line)) { flush(); html.push(`<h4>${inlineMd(line.replace(/^#+ /, ''))}</h4>`) }
    else if (/^### /.test(line)) { flush(); html.push(`<h3>${inlineMd(line.slice(4))}</h3>`) }
    else if (/^## /.test(line)) { flush(); html.push(`<h2>${inlineMd(line.slice(3))}</h2>`) }
    else if (/^# /.test(line)) { flush(); html.push(`<h1>${inlineMd(line.slice(2))}</h1>`) }
    else if (/^---+$/.test(line)) { flush(); html.push('<hr/>') }
    else if (/^\|.*\|$/.test(line)) { flushP(); flushUl(); flushOl(); table.push(line) }
    else if (/^> /.test(line)) { flush(); html.push(`<blockquote>${inlineMd(line.slice(2))}</blockquote>`) }
    else if (/^- /.test(line)) { flushP(); flushOl(); flushTable(); ul.push(line.slice(2)) }
    else if (/^\d+\.\s/.test(line)) { flushP(); flushUl(); flushTable(); if (!ol.length) olStart = Number(line.match(/^\d+/)[0]); ol.push(line.replace(/^\d+\.\s/, '')) }
    else { flushUl(); flushOl(); flushTable(); para.push(line) }
  }
  flush()
  return html.join('\n')
}

/**
 * 前付けの 2 つ目以降の h1（出題傾向・学習ガイドなど）に id を振り、目次へ足す項目を返す（純粋）。
 * 前付けは 1 ページにまとめて載せるので、先頭の h1（はじめに）はページ自身の目次項目になり、
 * 残りはここで ページ内リンク（href#fm-N）として nav.xhtml・toc.ncx に出す。h1 が 1 つだけなら何も足さない。
 */
// 目次の見出し文字列。タグを外し切ってから、残った < > を除く（入れ子・崩れたタグで <script 等が残らないように）
function plainLabel(inner) {
  let s = inner
  for (let prev = null; prev !== s;) { prev = s; s = s.replace(/<[^>]*>/g, '') }
  return s.replace(/[<>]/g, '').trim()
}

export function frontTocEntries(html, href) {
  const entries = []
  let n = 0
  const out = html.replace(/<h1(\s[^>]*)?>([\s\S]*?)<\/h1>/g, (m, attrs = '', inner) => {
    n++
    if (n === 1) return m
    const id = `fm-${n}`
    entries.push({ href: `${href}#${id}`, label: plainLabel(inner) })
    return `<h1${attrs} id="${id}">${inner}</h1>`
  })
  return { html: out, entries }
}
