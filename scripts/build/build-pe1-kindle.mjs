// 技術士第一次試験の完全解説 MDX（content/site/pe-first-stage/**）を
// 科目別7年分合本の Kindle 用 EPUB に変換する決定的ビルダー（Dシリーズ）。
// 戦略・価格の真実源: content/kindle/strategy.md
//
// 使い方:
//   node scripts/build/build-pe1-kindle.mjs --spec content/kindle/books/d-02/spec.json
//     --outDir <dir>（spec の outDir を上書き。既定 .tmp/kindle-<bookId>）
//
// spec スキーマ:
//   {
//     "bookId": "d-02", "title": "...", "subtitle": "...", "price": 390,
//     "sources": ["content/site/pe-first-stage/r01-aptitude/article.mdx", ...],
//     "frontMatter": "content/kindle/books/d-02/front-matter.md"   // 書き下ろし前付け（任意だが出版時は必須）
//   }
//
// MDX → XHTML 変換:
//   <details><summary>解答・解説</summary> → <div class="ans">（break-before:page でネタバレ防止）
//   <ExamPoint summary items>             → 要点ボックス <div class="exampoint">
//   <ArticleImage src(.webp)>             → sharp で JPEG 変換し OEBPS/img/ に同梱
//   KaTeX $...$ / $$...$$                 → katex renderToString({output:'mathml'}) を埋込
//   markdown（見出し/番号付き選択肢/箇条書き/表/引用）→ 最小レンダラで XHTML 化

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { resolve, basename, dirname, join } from 'node:path'
import { writeEpub, xhtmlDoc, xesc } from '../lib/epub-writer.mjs'
import { REPO_ROOT as REPO } from '../lib/repository-paths.mjs'
import { parseCliArgs } from '../lib/cli-args.mjs'
import { reviewRequestPage } from '../lib/kindle-review-request.mjs'
import { stripTags } from '../lib/strip-markup.mjs';
import { headingBandCss, kindleQualification } from '../lib/kindle-heading-band.mjs'
import { SECTION_BREAK_CSS, markSectionBreaks } from '../lib/kindle-section-break.mjs'
import { fitFigures, KINDLE_FIGURE_WIDTH_PATH } from '../lib/kindle-figure.mjs'
import { cleanupMdx, collapseRules } from '../lib/kindle-cleanup.mjs'
import { frontTocEntries } from '../lib/kindle-md.mjs'
import { splitTex } from '../lib/kindle-math-split.mjs'
import { ANSWER_CSS, styleAnswers } from '../lib/kindle-answer-style.mjs'

/** 図の src → 高さ/幅（画像を取り込むときに記録する） */
const figureRatios = new Map()
/** 図の src → 文字の大きさに合わせた表示幅（em） */
const figureEms = new Map()
const figureWidths = JSON.parse(readFileSync(join(REPO, KINDLE_FIGURE_WIDTH_PATH), 'utf8'))

const AUTHOR = 'doboku-note'
const PUBLISHER = 'doboku-note'
// 出典クレジットは spec.examName（試験名）と spec.creditIssuer（実施団体）で切替。
// 技術士系＝日本技術士会・第一次/第二次試験、施工管理技士＝全国建設研修センター等。
const DEFAULT_EXAM = '技術士第一次試験'
const DEFAULT_ISSUER = '公益社団法人 日本技術士会'
const creditBody = (examName, issuer = DEFAULT_ISSUER) =>
  `${issuer}が実施する${examName}の過去問題を出典としています。問題文の著作権は出典元に帰属します。解答・解説および編集・再構成は著者によるものです。`
const DISCLAIMER =
  '本書は正確を期して作成していますが、内容を保証するものではありません。法令・制度は改正されることがあるため、受験にあたっては必ず最新の一次情報をご確認ください。'

function parseArgs(argv) {
  const { spec, outDir } = parseCliArgs({ spec: { type: 'string' }, outDir: { type: 'string' } }, argv)
  if (!spec) throw new Error('--spec <content/kindle/books/*/spec.json> は必須')
  return { spec, outDir }
}

// ---- frontmatter ----------------------------------------------------------
function splitFrontmatter(raw) {
  // BOM(U+FEFF) と CRLF を先に均す。どちらも `^---\n` を外し、frontmatter が解析されないまま
  // 本文として印字され、章タイトルはファイル名（article.mdx）へフォールバックする。
  // 2026-08 に e-02/g-01/g-02 の配布 EPUB 全章で実発生（e-02 はその状態で審査に出ていた）。
  // BOM は目視できず、CRLF は Windows で作業すると working tree 全体に付く（既定 autocrlf）。
  const src = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const m = src.match(/^---\n([\s\S]*?)\n---\n/)
  if (!m) return { fm: {}, body: src }
  const fm = {}
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^(\w[\w-]*):\s*(.*)$/)
    if (kv) fm[kv[1]] = kv[2].replace(/^["']|["']$/g, '')
  }
  return { fm, body: src.slice(m[0].length) }
}

// ---- KaTeX → MathML（遅延 import: 数式ゼロの科目では katex 不要）----------
let katexMod = null
// KaTeX は関数適用（\max, \log 等）の後ろに不可視演算子 U+2061(⁡)/U+2062(⁢) を挿入する。
// これが msub/msup（子は正確に2つ）の3つ目の子になると MathML が構文不正になり
// epubcheck RSC-005（"要素 mrow/mo をここに書いてはいけません"）で落ちる（D-01 で実発生）。
// 不可視演算子は視覚的に無なので除去する＝子数が正され、レンダリングは不変。
function sanitizeMathml(html) {
  return html
    // (1) 不可視演算子 U+2061..2064 を除去（msub/msup の3つ目の子で構文不正になる）
    .replace(/<mo[^>]*>[⁡⁢⁣⁤]<\/mo>/g, '')
    // (2) 多文字演算子（\bmod 等）で KaTeX が <mo><mrow><mi>..</mi>..</mrow></mo> を出すが
    //     <mo> はテキストのみ許容。内側のタグを剥がしてテキスト化する（例: mod）。
    .replace(/<mo([^>]*)>\s*<mrow>([\s\S]*?)<\/mrow>\s*<\/mo>/g,
      (_, attrs, inner) => `<mo${attrs}>${stripTags(inner)}</mo>`)
    // (3) mtable/mtd の width 属性は EPUB3 MathML の content model で不許可（RSC-005）。
    //     KaTeX が \begin{array} 等で width="100%" を出す。除去（レイアウトは CSS 側）。
    //     width が正当な mspace には触れない。
    .replace(/(<(?:mtable|mtd)\b[^>]*?)\s+width="[^"]*"/g, '$1')
}
async function mathToMathml(src, displayMode) {
  if (!katexMod) katexMod = (await import('katex')).default
  const html = katexMod.renderToString(src, { output: 'mathml', displayMode, throwOnError: false })
  return sanitizeMathml(html)
}

// ---- MDX 前処理: コンポーネント・数式をトークン化 --------------------------
// トークンは私用領域文字で挟み、xesc を素通りさせた後に実マークアップへ復元する
const TOK = (i) => `${i}`

async function preprocess(body, articleDir, images, imageSrc) {
  const tokens = []
  const push = (html) => {
    tokens.push(html)
    return TOK(tokens.length - 1)
  }

  // 原稿の数値文字参照（&#x2460;→① など）を先に文字へ戻す。残すと後段の XML エスケープで「&amp;#x2460;」になり、
  // 読者の画面に生の文字列が出る（2026-11-10 e-02 QA: 令和7・8年度 問題B の丸数字ほか）。A 系は normalizeText で同じことをしている。
  let out = body
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))

  // サイト専用 MDX コンポーネントで Kindle に不要なものは丸ごと除去。
  // RelatedKeywords（関連キーワードリンク）は items={[...]} を含む自己完結タグで、
  // 未処理だと解説末尾に生の JSX/JSON が露出する（全 D/B 本で漏出を QA が検出）。
  out = out.replace(/<RelatedKeywords[\s\S]*?\/>/g, '')
  // サイトの別ページへの導線だけの節と段落は Kindle では行き先が無いので除く（サイトの原稿には残す）。
  // 「## 論点の出題傾向」は頻出論点ランキングへの案内の節で、残すと章の問題数（h2 の数）も 1 つ多くなる。
  // 解答速報の案内（令和8年度の自己採点ページへ送る段落）も同じ扱い（2026-11-28 Kindle 再編の QA で検出）
  // 本文の途中にある MDX の import 行は Kindle では文字として印字される（2026-11-29・2級一次の 5 冊で発生）
  out = out.replace(/^import [^\n]*from ['"][^'"\n]+['"];?[ \t]*\n?/gm, '')
  out = out.replace(/^## 論点の出題傾向\n[\s\S]*?(?=^## |(?![\s\S]))/m, '')
  out = out.replace(/^[^\n]*解答速報[^\n]*\n?/gm, '')
  // 分野別の出題傾向のガイドへ送る段落（「…5年で3回以上出た論点は[…の出題傾向](/exam/…)にまとめています。」）も同じ扱い。
  // 年度で分けた巻では「5年」が誤りになり、行き先も本の中に無い（2026-12-04 測量士の分冊の QA で検出）
  out = out.replace(/^[^\n]*\[[^\]\n]*出題傾向\]\(\/[^)\n]*\)[^\n]*\n?/gm, '')
  // 関連記事の導線（サイトの別ページへのリンク集）。Kindle では行き先が無いので除く（2026-11-28 に g-01 の元記事へ入り、ビルドが止まった）
  out = out.replace(/<SeeAlso[\s\S]*?\/>/g, '')
  // CareerAffiliate（転職アフィリの広告枠）はサイト専用。未処理だと生 JSX が本文に露出し、
  // かつ Kindle 本にアフィリ広告を載せることになる（1級土木 primary-* で 48 箇所・2026-08-03 発覚）。
  out = out.replace(/<CareerAffiliate[\s\S]*?\/>/g, '')
  // MagazineCard は note マガジンの販売カード。Kindle に他チャネルの販促を載せない。
  // カードの直前の前置き 1 段落（「…印刷用PDFがある。」など PDF・マガジン・note を案内する文）も一緒に外す
  // （2026-11-10 e-02 QA: カードだけ消えて前置きの文が本文に残り、案内先の無い文になっていた）。
  out = out.replace(/^[^\n<]*(?:PDF|マガジン|note)[^\n]*\n\n(?=<MagazineCard)/gm, '')
  out = out.replace(/<MagazineCard[\s\S]*?\/>/g, '')
  // Callout は中身のある本文なので捨てず、見出し付きの段落へ均す。内側は markdown のまま
  // 返して既存の変換に通す（リスト・番号付きリストを保つため）。
  out = out.replace(/<Callout\b([^>]*)>([\s\S]*?)<\/Callout>/g, (whole, props, inner) => {
    const title = (props.match(/title="((?:[^"\\]|\\.)*)"/) || [])[1] || ''
    return `\n\n${title ? `**${title}**\n\n` : ''}${inner.trim()}\n\n`
  })

  // 図のキャプション（<p className="text-center">図 …</p>）は中央寄せの段落へ。未処理だと JSX の文字列がそのまま本文に出る
  // （2026-11-28 1級土木 第1次検定の年度別の巻の QA で検出・81 か所）
  out = out.replace(/<p className="text-center">([\s\S]*?)<\/p>/g, (_, t) => push(`<p class="cap">${xesc(t.trim())}</p>`))

  // 画像 → img（webp/png/svg は sharp で JPEG 化して同梱）。
  // `<ArticleImage .../>`（総監・技術士系）と生の `<img .../>`（1級土木 primary-* 等）の
  // 両方を同じ経路に載せる。生 img を見ていなかったため、civil-construction-1 の
  // 過去問は図 219 枚が 1 枚も入らず「下図の…」だけが残る本になっていた（2026-08-03 発覚）。
  const imgRe = /<(?:ArticleImage|img)\s+([\s\S]*?)\/>/g
  const imgTasks = []
  out = out.replace(imgRe, (whole, props) => {
    const src = (props.match(/src="([^"]+)"/) || [])[1] || ''
    const alt = (props.match(/alt="([^"]*)"/) || [])[1] || ''
    // サイト絶対パス（/posts/...）以外は外部画像なので同梱しない（丸ごと落とす）
    if (!/^\/posts\//.test(src)) return ''
    // src は /posts/{category}/{slug}/img/{file} のサイト絶対パス。
    // 画像の SoT は content/site/{category}/{slug}/img/{file}（R2 はこれをミラーする
    // CDN に過ぎず、asset-storage の offload 対象にも含まれない）なので直接そこへ解決する。
    // 旧 R2 ローカルミラー（.local 配下）は廃止済み（tests/repository-paths.test.mjs が復活を禁止）。
    const local = resolve(REPO, 'content/site', src.replace(/^\/posts\//, ''))
    // 年度スコープ付き href。合本/科目別合本は年度をまたいで同名の別図（q3-5-fig.jpg 等）を
    // 持つため、basename のみだと後年度の図が先年度の図に黙って差し替わる（実害を QA で検出）。
    // 記事ディレクトリ名（r01-basic 等）を前置して一意化する。
    const artId = basename(dirname(dirname(local))) // .../r01-basic/img/x.webp → r01-basic
    // svg も必ず .jpg に正規化する（sharp で JPEG 化するのに拡張子が .svg のまま残ると
    // 「中身 JPEG・名前 .svg」になり、KDP 変換が拡張子で SVG 解析を試みて失敗する。epubcheck は
    // media-type=image/jpeg と実体一致のため素通り。2026-07-20 b-heisei 出版不能の真因）
    const jpgName = basename(local).replace(/\.(svg|webp|png|jpg|jpeg)$/i, '.jpg')
    const href = `img/${artId}-${jpgName}`
    imgTasks.push({ local, href, src })
    return push(`<div class="fig"><img src="${href}" alt="${xesc(alt)}"/></div>`)
  })

  // 要点の枠の中の数式は、枠ごとトークンにすると後段の数式変換に届かず `$O(n \\log n)$` が生で出る（2026-12-09 情報工学 QA）。
  // 先に枠の中の $…$ だけ MathML のトークンにする。items は JSX の文字列なので `\\` を `\` に戻してから変換する
  for (const blk of [...out.matchAll(/<ExamPoint[\s\S]*?(?:<\/ExamPoint>|\/>)/g)]) {
    let conv = blk[0]
    for (const m of [...blk[0].matchAll(/\$([^$\n]+?)\$/g)]) {
      const tex = m[1].replace(/\\\\/g, '\\')
      const mathml = (await Promise.all(splitTex(tex).map((t) => mathToMathml(t, false)))).join(' ')
      conv = conv.replace(m[0], () => push(mathml))
    }
    if (conv !== blk[0]) out = out.replace(blk[0], () => conv)
  }

  // ExamPoint（インライン型 <ExamPoint>一文</ExamPoint>）→ 要点ボックス。
  // 2級土木 primary 等で使用。props 自己終了型より先に処理し greedy 誤マッチを防ぐ。
  out = out.replace(/<ExamPoint>([\s\S]*?)<\/ExamPoint>/g, (whole, text) =>
    push(`<div class="exampoint"><p class="ep-head"><strong>要点</strong>　${xesc(text.trim())}</p></div>`))

  // ExamPoint（自己終了 props 型 <ExamPoint summary= items= />）→ 要点ボックス
  out = out.replace(/<ExamPoint([\s\S]*?)\/>/g, (whole, props) => {
    const summary = (props.match(/summary="((?:[^"\\]|\\.)*)"/) || [])[1] || ''
    const itemsSrc = (props.match(/items=\{\[([\s\S]*?)\]\}/) || [])[1] || ''
    const items = [...itemsSrc.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1])
    const lis = items.map((t) => `<li>${xesc(t)}</li>`).join('')
    return push(
      `<div class="exampoint"><p class="ep-head"><strong>要点</strong>　${xesc(summary)}</p>${lis ? `<ul>${lis}</ul>` : ''}</div>`,
    )
  })

  // details（解答・解説）→ 改ページ付き解答ブロック
  out = out
    .replace(/<details>\s*<summary>解答・解説<\/summary>/g, () =>
      push('<div class="ans"><p class="ans-head"><strong>解答・解説</strong></p>'))
    .replace(/<\/details>/g, () => push('</div>'))

  // KaTeX（block → inline の順）
  let hasMath = false
  const blocks = [...out.matchAll(/\$\$([\s\S]+?)\$\$/g)]
  for (const m of blocks) {
    hasMath = true
    // 長い式は 1 つの MathML だと右端で切れるので、分けた式を並べて折り返せるようにする
    const parts = splitTex(m[1])
    const mathml = parts.length === 1 ? await mathToMathml(m[1], true) : (await Promise.all(parts.map((t) => mathToMathml(`\\displaystyle ${t}`, false)))).join(' ')
    out = out.replace(m[0], () => push(`<div class="math">${mathml}</div>`))
  }
  const inlines = [...out.matchAll(/\$([^$\n]+?)\$/g)]
  for (const m of inlines) {
    hasMath = true
    const mathml = (await Promise.all(splitTex(m[1]).map((t) => mathToMathml(t, false)))).join(' ')
    out = out.replace(m[0], () => push(mathml))
  }

  // 画像変換（sharp・重複 href は1回だけ）。href は年度スコープ付きで一意なので、
  // 同一 href の再登場は同一図の再参照のみ。異なる実ファイルが同一 href に来たら
  // 衝突事故なので停止して機械検知する（無音上書きの再発防止）。
  for (const t of imgTasks) {
    if (images.has(t.href)) {
      if (imageSrc.get(t.href) !== t.local) {
        throw new Error(`画像 href 衝突: ${t.href} に別ファイルが写像 (${imageSrc.get(t.href)} vs ${t.local})`)
      }
      continue
    }
    if (!existsSync(t.local)) throw new Error(`画像が見つからない: ${t.local}`)
    const { default: sharp } = await import('sharp')
    const buf = await sharp(t.local).flatten({ background: '#ffffff' }).jpeg({ quality: 88 }).toBuffer()
    images.set(t.href, buf)
    const meta = await sharp(buf).metadata()
    figureRatios.set(t.href, meta.height / meta.width)
    if (figureWidths[t.src]) figureEms.set(t.href, figureWidths[t.src])
    imageSrc.set(t.href, t.local)
  }

  // 未処理のサイト専用コンポーネントが残っていないか実査する。残ると markdown 変換で
  // エスケープされ、生 JSX（`&lt;CareerAffiliate ...`）がそのまま本文に印刷される。
  // 「知らないコンポーネントは黙って素通り」が事故の温床なので、build を止めて名前を出す。
  const leaked = [...new Set([...out.matchAll(/<([A-Z][A-Za-z0-9]*)[\s/>]/g)].map((m) => m[1]))]
  if (leaked.length) {
    throw new Error(
      `未処理のサイト専用コンポーネントが本文に残っている: ${leaked.join(', ')}\n` +
      '  → 除去するなら preprocess に replace を追加、本文に必要なら XHTML へ変換する処理を書く',
    )
  }

  return { text: out, tokens, hasMath }
}

// ---- 最小 markdown → XHTML レンダラ ---------------------------------------
// 本文の Markdown リンク（e-Gov の条文など）は Kindle では押して確かめる先にならず、生の記法が見えるので文字だけにする（2026-11-26）
// 原稿の文字参照（MDX で `<<` を `&lt;&lt;`・波括弧を `&#123;` と書いた所）は文字に戻してから xesc する。戻さないと `&amp;lt;` になり記号名のまま印字される（2026-12-09 情報工学 R06 Ⅲ-26 で検出）
const decodeEntities = (s) => s.replace(/&(lt|gt|amp|quot|#\d+|#x[0-9a-f]+);/gi, (m, e) => {
  const named = { lt: '<', gt: '>', amp: '&', quot: '"' }[e.toLowerCase()]
  if (named) return named
  return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)))
})
// `…` のインラインコードは等幅にする（記号のまま出ると読者には意味の無い文字になる。2026-12-09 情報工学 QA）
const inlineMd = (s) => xesc(decodeEntities(s.replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, '$1'))).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`\n]+)`/g, '<code>$1</code>')

function mdToXhtml(text) {
  const lines = cleanupMdx(text).split('\n')
  const html = []
  let para = []
  let ul = []
  let ol = []
  let table = []
  const flushP = () => { if (para.length) { html.push(`<p>${para.map(inlineMd).join('<br/>')}</p>`); para = [] } }
  const flushUl = () => { if (ul.length) { html.push(`<ul>${ul.map((t) => `<li>${inlineMd(t)}</li>`).join('')}</ul>`); ul = [] } }
  // 選択肢の中の字下げした続きの行（条件の式など）は同じ項目の改行として出す
  const flushOl = () => { if (ol.length) { html.push(`<ol class="opts">${ol.map((t) => `<li>${t.split('\n').map(inlineMd).join('<br/>')}</li>`).join('')}</ol>`); ol = [] } }
  const flushTable = () => {
    if (!table.length) return
    const rows = table
      // 区切り行（|---|:---:|）だけを除く。先頭のセルが空の見出し行（|  | (ア) | (イ) |）を区切り行と
      // 取り違えて落とすと、組合せ問題の列名が消えて解けなくなる（2026-11-28 総監 択一 b-r02〜r06 の QA で検出）
      .filter((r) => !r.replace(/^\||\|$/g, '').split('|').every((c) => /^\s*:?-+:?\s*$/.test(c)))
      .map((r) => r.replace(/^\||\|$/g, '').split('|').map((c) => `<td>${inlineMd(c.trim())}</td>`).join(''))
      .map((cells) => `<tr>${cells}</tr>`)
    html.push(`<table class="tbl">${rows.join('')}</table>`)
    table = []
  }
  const flush = () => { flushP(); flushUl(); flushOl(); flushTable() }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const line = raw.replace(/\s+$/, '')
    // コードの囲み（```言語 〜 ```）は字下げと記号をそのまま等幅で出す。段落として扱うと囲みの記号が印字され、
    // 字下げも消える（2026-12-09 情報工学のプログラムの問題で検出）
    if (/^```/.test(line.trim())) {
      flush()
      const body = []
      while (++i < lines.length && !/^```\s*$/.test(lines[i].trim())) body.push(lines[i].replace(/\s+$/, ''))
      html.push(`<pre class="code"><code>${xesc(decodeEntities(body.join('\n')))}</code></pre>`)
      continue
    }
    if (!line.trim()) {
      // 空行: 段落・表は閉じる。ただしリスト(ol/ul)は次の非空行が同種リストの続きなら
      // 閉じない。原稿は選択肢間に空行を挟む loose list で、閉じると各項目が別 <ol> 化し
      // 番号が毎回 1 にリセットされる（全選択肢が「1.」表示になる実害を QA で検出）。
      const next = lines.slice(i + 1).map((l) => l.replace(/\s+$/, '')).find((l) => l.trim())
      flushP(); flushTable()
      if (!(next && (/^\d+\.\s/.test(next) || (ol.length && /^\s{2,}\S/.test(next))))) flushOl()
      if (!(next && /^- /.test(next))) flushUl()
    }
    // 選択肢の続きの行（項目の後に字下げで書いた行。2026-12-09 経営工学 R07 Ⅲ-24 で、選択肢が 1 項目ずつの ol に分かれ全部「1.」になった）
    else if (ol.length && /^\s{2,}\S/.test(line) && !/^\s*\d+\.\s/.test(line)) { ol[ol.length - 1] += `\n${line.trim()}` }
    else if (/^\d+$/.test(line.trim())) { flush(); html.push(line.trim()) } // トークン単独行
    else if (/^#{4,6} /.test(line)) { flush(); html.push(`<h4>${inlineMd(line.replace(/^#+ /, ''))}</h4>`) }
    else if (/^### /.test(line)) { flush(); html.push(`<h3>${inlineMd(line.slice(4))}</h3>`) }
    else if (/^## /.test(line)) { flush(); html.push(`<h2>${inlineMd(line.slice(3))}</h2>`) }
    else if (/^# /.test(line)) { flush(); html.push(`<h1>${inlineMd(line.slice(2))}</h1>`) }
    else if (/^---+$/.test(line)) { flush(); html.push('<hr/>') }
    else if (/^\|.*\|$/.test(line)) { flushP(); flushUl(); flushOl(); table.push(line) }
    else if (/^> /.test(line)) { flush(); html.push(`<blockquote>${inlineMd(line.slice(2))}</blockquote>`) }
    else if (/^- /.test(line)) { flushP(); flushOl(); flushTable(); ul.push(line.slice(2)) }
    else if (/^\d+\.\s/.test(line)) { flushP(); flushUl(); flushTable(); ol.push(line.replace(/^\d+\.\s/, '')) }
    else { flushUl(); flushOl(); flushTable(); para.push(line) }
  }
  flush()
  return collapseRules(html.join('\n'))
}

function restoreTokens(html, tokens) {
  // 要点の枠の中の数式はトークンの中のトークンなので、残りが無くなるまで戻す
  let prev
  do { prev = html; html = html.replace(/(\d+)/g, (_, i) => tokens[Number(i)]) } while (html !== prev)
  return html
}

// ---- EPUB CSS --------------------------------------------------------------
const EPUB_CSS = `
body { font-family: serif; line-height: 1.7; margin: 0 4%; }
h1 { font-size: 1.5em; line-height: 1.4; margin: 1em 0 0.8em;
  border-bottom: 3px solid #1d5a8a; padding-bottom: 0.3em; color: #0c3a5e; }
h2 { font-size: 1.15em; margin: 0 0 0.6em; padding: 0.3em 0.5em;
  background: #e8f0f7; border-left: 4px solid #1d5a8a; color: #0c3a5e;
  break-before: page; page-break-before: always; }
h3 { font-size: 1.05em; margin: 1.2em 0 0.5em; color: #0c3a5e; }
p { margin: 0 0 0.6em; }
code { font-family: monospace; }
pre.code { font-family: monospace; font-size: 0.85em; line-height: 1.45; white-space: pre-wrap; margin: 0.4em 0 0.8em; padding: 0.4em 0.6em; background: #f5f5f5; border: 1px solid #ddd; }
ul { margin: 0 0 1em; padding-left: 1.2em; }
li { margin-bottom: 0.4em; }
ol.opts { margin: 0.4em 0 0.6em; padding-left: 1.6em; }
ol.opts li { margin-bottom: 0.3em; }
.ans { background: #f4f8f4; border-left: 3px solid #2f7a3e; padding: 0.3em 0.6em 0.5em;
  break-before: page; page-break-before: always; }
.ans-head { margin: 0.2em 0 0.5em; }
.exampoint { background: #fbf6ec; border: 1px solid #d9c48f; border-radius: 4px;
  padding: 0.4em 0.7em; margin: 0.6em 0; }
.ep-head { margin: 0 0 0.3em; }
.fig { text-align: center; margin: 0.8em 0; }
.cap { text-align: center; font-size: 0.9em; color: #555; margin: 0.2em 0 0.8em; }
.fig img { max-width: 100%; }
.math { text-align: center; margin: 0.6em 0; }
table.tbl { border-collapse: collapse; margin: 0.6em 0; }
table.tbl td { border: 1px solid #bbb; padding: 0.25em 0.5em; }
blockquote { margin: 0.4em 0 0.8em; padding: 0.2em 0.8em; border-left: 3px solid #9db8cc;
  color: #444; }
.cover-title { text-align: center; margin-top: 25%; }
.cover-title h1 { border: none; font-size: 1.7em; color: #0c3a5e; }
.cover-title .sub { font-size: 1.2em; margin-top: 0.5em; }
.cover-title .author { margin-top: 3em; font-size: 1.1em; }
.front { margin-top: 2em; }
.front h1 { border-bottom: none; }
.front h2 { break-before: auto; page-break-before: auto; margin-top: 1.4em; }
.credit { font-size: 0.9em; color: #444; line-height: 1.9; }
hr { border: none; border-top: 1px solid #ddd; margin: 1em 0; }
`

// =====================================================================
async function main() {
  const args = parseArgs(process.argv.slice(2))
  const spec = JSON.parse(readFileSync(resolve(REPO, args.spec), 'utf8'))
  for (const k of ['bookId', 'title', 'subtitle', 'sources']) {
    if (!spec[k]) throw new Error(`spec に ${k} がありません`)
  }

  const outDir = resolve(REPO, args.outDir || spec.outDir || `.tmp/kindle-${spec.bookId}`)
  mkdirSync(outDir, { recursive: true })

  const images = new Map() // href -> Buffer(JPEG)
  figureRatios.clear()
  figureEms.clear()
  const imageSrc = new Map() // href -> local path（衝突検知用）
  const pages = []

  // 扉・出典
  const credit = spec.creditBody || creditBody(spec.examName || DEFAULT_EXAM, spec.creditIssuer)
  pages.push({
    id: 'p-title', href: 'p-title.xhtml', label: '扉',
    content: xhtmlDoc(spec.title,
      `<div class="cover-title"><h1>${xesc(spec.title)}</h1>
<p class="sub">― ${xesc(spec.subtitle)} ―</p>
<p class="author">${xesc(AUTHOR)}</p></div>`),
  })
  pages.push({
    id: 'p-credit', href: 'p-credit.xhtml', label: '出典・免責',
    content: xhtmlDoc('出典・免責',
      `<div class="front"><h1>出典・免責</h1>
<p class="credit"><strong>出典</strong><br/>${xesc(credit)}</p>
<p class="credit"><strong>免責</strong><br/>${xesc(DISCLAIMER)}</p>
<p class="credit"><strong>著者</strong>　${xesc(AUTHOR)}<br/>
<strong>発行</strong>　${xesc(PUBLISHER)}</p></div>`),
  })

  // 書き下ろし前付け（KDP 差別化の中核。無い場合は警告して続行 = QA が FAIL にする）
  if (spec.frontMatter) {
    const fmPath = resolve(REPO, spec.frontMatter)
    if (existsSync(fmPath)) {
      const { body } = splitFrontmatter(readFileSync(fmPath, 'utf8'))
      const pre = await preprocess(body, null, images, imageSrc)
      const front = frontTocEntries(markSectionBreaks(restoreTokens(mdToXhtml(pre.text), pre.tokens), 'front'), 'p-front.xhtml')
      pages.push({
        id: 'p-front', href: 'p-front.xhtml', label: 'はじめに・出題傾向と学習ガイド', tocExtra: front.entries,
        content: xhtmlDoc('はじめに', `<div class="front">${front.html}</div>`),
      })
    } else {
      console.warn(`WARN: 書き下ろし前付けが未作成: ${spec.frontMatter}（出版前に kindle-book-composer で作成すること）`)
    }
  } else {
    console.warn('WARN: spec に frontMatter が無い（書き下ろしゼロは KDP 差別化を欠く。出版前に必ず追加）')
  }

  // 年度章
  let mathPages = 0
  let qTotal = 0
  for (const [i, srcRel] of spec.sources.entries()) {
    const srcPath = resolve(REPO, srcRel)
    const raw = readFileSync(srcPath, 'utf8')
    const { fm, body } = splitFrontmatter(raw)
    const label = fm.shortTitle || fm.title || basename(srcRel)
    const articleDir = resolve(srcPath, '..')

    const pre = await preprocess(body, articleDir, images, imageSrc)
    const qCount = fm.group === 'textbook' ? null : (pre.text.match(/^## /gm) || []).length // 前処理で除いた節（論点の出題傾向など）を数えない
    const chapterTitle = qCount === null ? label : label + `（${qCount}問）`
    qTotal += qCount ?? 0
    if (pre.hasMath) mathPages++

    const inner = `<h1>${xesc(chapterTitle)}</h1>\n` + restoreTokens(mdToXhtml(pre.text), pre.tokens)
    pages.push({
      id: `chap-${String(i + 1).padStart(2, '0')}`,
      href: `chap-${String(i + 1).padStart(2, '0')}.xhtml`,
      label: chapterTitle,
      content: xhtmlDoc(label, markSectionBreaks(inner, 'questions')),
      properties: pre.hasMath ? 'mathml' : undefined,
    })
  }
  pages.push(reviewRequestPage())
  // 図の大きさと位置（見出しだけ・図だけのページを減らす）
  for (const page of pages) page.content = styleAnswers(fitFigures(page.content, figureRatios, figureEms))

  const resources = [...images.entries()].map(([href, data], i) => ({
    id: `img-${String(i + 1).padStart(3, '0')}`,
    href,
    mediaType: 'image/jpeg',
    data,
  }))

  const epubPath = writeEpub(
    {
      meta: {
        title: `${spec.title} ― ${spec.subtitle}`,
        author: AUTHOR,
        publisher: PUBLISHER,
        description: spec.description ||
          `${spec.examName || DEFAULT_EXAM}「${spec.subtitle}」の過去問を全問解説した演習書。`,
        rights: credit,
      },
      css: EPUB_CSS + headingBandCss(kindleQualification(spec.bookId)) + ANSWER_CSS + SECTION_BREAK_CSS,
      pages,
      resources,
    },
    { outDir, fileName: `${spec.bookId}.epub` },
  )

  console.log(`書籍: ${spec.title} ― ${spec.subtitle}（${spec.bookId}）`)
  console.log(`収録: ${spec.sources.length} 章 / ${qTotal} 問 / 画像 ${resources.length} 点 / MathML 章 ${mathPages}`)
  console.log(`出力: ${epubPath}`)
}

main().catch((e) => {
  console.error('ERROR:', e.message)
  process.exit(1)
})
