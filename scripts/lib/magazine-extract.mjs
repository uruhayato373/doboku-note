/**
 * magazine-extract.mjs — magazine-pdf.json の include/exclude で記事から PDF に載せる部分を切り出す（magazine-to-pdf と テストが共有）。
 */
// from 見出し〜to 見出し直前(exclusive)を切り出す。末尾の区切り線 --- は除去。
function sliceRange(content, fromRe, toRe) {
  const s = content.match(new RegExp(fromRe, 'm'))
  if (!s) throw new Error(`include.from が見つかりません: ${fromRe}`)
  const after = content.slice(s.index)
  const e = toRe ? after.match(new RegExp(toRe, 'm')) : null
  // 終わりが当たらないと黙って末尾（自己点検・記事の誘導）まで載るので止める（2026-11-30・見出しの改名で 500 本超が外れていた）
  if (toRe && !e) throw new Error(`include.to が見つかりません: ${toRe}`)
  const body = e ? after.slice(0, e.index) : after
  return body.trim().replace(/\s*\n---\s*$/, '').trim()
}

// from〜to 直前(lookahead)を除去。同一パターンが複数回出る場合(予想問題1/2 など)も
// 全件除去するため global。
function dropRange(text, fromRe, toRe) {
  const re = new RegExp(`${fromRe}[\\s\\S]*?(?=${toRe})`, 'gm')
  return text.replace(re, '')
}

export function extract(content, article) {
  const h1 = (content.match(/^#\s+.+$/m) || [''])[0]
  const includes = article.include && article.include.length ? article.include : [{ from: '^#\\s+', to: null }]
  let body = includes.map((r) => sliceRange(content, r.from, r.to)).join('\n\n---\n\n')
  // H1 は下の `md` で先頭に別途置くため、本文側に残った H1 を落とす。
  // include 省略時の既定範囲 `^#\s+`（H1〜末尾）や、H1 を含む include 指定だと
  // タイトルが 2 回印字される（2026-07-31 実測: 設問3施策バンク12本・5管理クロスTO6本）。
  body = body.replace(/^\s*#\s+.+(\r?\n)+/, '')
  for (const r of article.exclude || []) {
    if (!r.to) throw new Error('exclude には to が必要です')
    body = dropRange(body, r.from, r.to)
  }
  const title = article.title || (h1.match(/^#\s+(.+)$/) || [, ''])[1]
  return { md: `${h1}\n\n${body.trim()}\n`, title }
}
