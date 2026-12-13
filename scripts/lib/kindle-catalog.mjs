/**
 * kindle-catalog.mjs — Kindle 書籍の行（商品の正本 config/products.json の Kindle 商品の catalog）を読んで集約・検証する pure module。
 * 書籍の行は正本の中にだけあり、写しのファイルは作らない（2026-11-20 に写しの catalog.json を廃止）。
 * 書き換えは product-registry.mjs の updateKindleCatalog か npm run product -- set kindle-<書籍id> だけ。
 *
 * 主な利用者は admin の販売状態（Kindle タブ）（表示専用）。KDP 台帳の母数判定 `kdpLiveBookIdsAsOf` だけは
 * check-kdp-report-freshness と business-direction も共有する。
 * 判定ロジックはここに 1 本化し、admin 側で重複実装しない。
 *
 * 副作用は fs の read-only アクセスと git log（read-only）のみ。ネットワーク・書き込みは
 * 一切しない。`config/kdp-memo.json`（accountEmail 等の秘密混じり）は読まない。
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { join, basename } from 'node:path'
import { KINDLE_BOOKS_REL, KINDLE_BOOKS_ROOT, REPO_ROOT } from './repository-paths.mjs'
import { datasetPath } from './datasets.mjs'

/** 書籍の行を持つファイル（商品の正本）のリポジトリ相対パス */
export const KINDLE_CATALOG_SOURCE = datasetPath('config.products')
export const ROYALTIES_PATH = join(REPO_ROOT, datasetPath('kdp.royalties'))
export const KINDLE_DIST_DIR = join(REPO_ROOT, 'scripts/kindle-dist')

/**
 * 本のフォルダの中のファイル（spec.json・cover.json・pop-image.json）のリポジトリ相対パス。
 * フォルダ名は書籍 id（A 系は大文字）。表紙の spec の id が小文字（a-01）でも同じフォルダを引けるよう、大文字小文字は区別しない。
 * 本のフォルダが無ければ id のままのパスを返す（呼び手が existsSync で確かめる）。
 */
export function kindleBookFile(id, name) {
  const dirs = existsSync(KINDLE_BOOKS_ROOT) ? readdirSync(KINDLE_BOOKS_ROOT) : []
  const dir = dirs.includes(id) ? id : (dirs.find((d) => d.toLowerCase() === String(id).toLowerCase()) ?? id)
  return `${KINDLE_BOOKS_REL}/${dir}/${name}`
}
export const kindleSpecPath = (id) => kindleBookFile(id, 'spec.json')
export const kindleCoverSpecPath = (id) => kindleBookFile(id, 'cover.json')

/** spec.json を持つ本の書籍 id（フォルダ名）の一覧 */
export function kindleSpecIds() {
  if (!existsSync(KINDLE_BOOKS_ROOT)) return []
  return readdirSync(KINDLE_BOOKS_ROOT).filter((d) => existsSync(join(KINDLE_BOOKS_ROOT, d, 'spec.json'))).sort()
}

/**
 * KDP 月次台帳（data/kdp/royalties.json の months[].books[]）の 1 行が、集計の対象（doboku-note の本）か。
 * 対象＝bookId が付いている行。bookId が null の行は、取得時に catalog の ASIN へ結びつかなかった行で、
 * 同じ KDP 口座に載る他サイトの本（stats47 など）。doboku-note の売上ではないので、合計にも資格別にも
 * unknown にも入れない（2026-12 以前は channel-economics だけが unknown.kindle に入れて手取りを水増ししていた。DN-1369）。
 * bookId が付いているのに catalog に無い本は、対象だが資格が決まらない行として各呼び手が扱う
 * （business-direction は catalog 内だけを合算、product-sales は unresolved で partial、channel-economics は unknown）。
 * @param {{ bookId?: string | null } | null | undefined} book
 */
export function isKdpTargetBook(book) {
  return Boolean(book?.bookId)
}

/**
 * 書籍の状態の語彙。draft=作っている途中（EPUB・表紙・販売文・QA がそろっていない）、ready=出品できる状態（KDP には未提出）、
 * in_review=KDP の審査中、live=販売中、unpublished=販売停止、rejected=KDP に差し戻された
 */
export const KINDLE_STATUSES = ['draft', 'ready', 'in_review', 'live', 'unpublished', 'rejected']
export const KINDLE_STATUS_LABELS = {
  draft: '制作中', ready: '出品できる', in_review: '審査中', live: '販売中', unpublished: '販売停止', rejected: '差し戻し',
}

/**
 * 公開の予定（catalog.plans[]）の action の語彙。KDP への操作は人の承認を得てから行うので、ここは予定を書くだけ。
 * publish=新しく出版する、unpublish=販売を止める、reprice=価格を変える、select-enroll=KDP セレクトに入れる、
 * replace-manuscript=販売中の本の原稿を差し替える
 */
export const KINDLE_PLAN_ACTIONS = ['publish', 'unpublish', 'reprice', 'select-enroll', 'replace-manuscript']
export const KINDLE_PLAN_LABELS = {
  publish: '出版', unpublish: '販売停止', reprice: '価格変更', 'select-enroll': 'セレクト加入', 'replace-manuscript': '原稿差し替え',
}

/** 書籍の予定を日付の順に返す（純粋）。日付の無い予定は末尾 */
export function plansOf(book) {
  return [...(Array.isArray(book?.plans) ? book.plans : [])].sort((a, b) => String(a.date ?? '9999').localeCompare(String(b.date ?? '9999')))
}

/**
 * 予定が済んだか（純粋）。済んだ日を記録した `done` か、台帳の状態から決まるもの（出版＝審査中か販売中・販売停止＝販売停止・価格変更＝今の価格）。
 * 原稿の差し替えとセレクト加入は状態から分からないので、行ったら `npm run product -- plan-done kindle-<id> <action>` で `done` を書く
 */
export function planDone(book, plan) {
  if (plan?.done) return true
  if (plan?.action === 'publish') return ['in_review', 'live'].includes(book?.status)
  if (plan?.action === 'unpublish') return book?.status === 'unpublished'
  if (plan?.action === 'reprice') return plan.price != null && book?.priceJpy === plan.price
  return false
}

/**
 * 予定の状態（純粋）: done（済み）／ overdue（予定日を過ぎて済んでいない）／ due（todayKey から 7 日以内）／ planned
 */
export function planState(book, plan, todayKey) {
  if (planDone(book, plan)) return 'done'
  if (!plan?.date || !todayKey) return 'planned'
  if (plan.date < todayKey) return 'overdue'
  const weekEnd = new Date(Date.parse(`${todayKey}T00:00:00Z`) + 6 * 864e5).toISOString().slice(0, 10)
  return plan.date <= weekEnd ? 'due' : 'planned'
}

/** まだ来ていない最初の予定（todayKey 以降）。無ければ過ぎた予定のうち最後のもの（遅れとして見せる）。無ければ null（純粋） */
export function nextPlanOf(book, todayKey) {
  const plans = plansOf(book).filter((p) => p.date)
  return plans.find((p) => p.date >= todayKey) ?? plans.at(-1) ?? null
}

/**
 * 正本の Kindle の行どうしの参照の検査（純粋）: supersedes / supersededBy の id が実在し、互いに対応すること。
 * @param {Array} books catalog の配列
 * @returns {string[]} 問題の一覧
 */
export function supersedeErrors(books) {
  const byId = new Map((books ?? []).map((b) => [b.id, b]))
  const errors = []
  for (const b of books ?? []) {
    for (const [field, back] of [['supersedes', 'supersededBy'], ['supersededBy', 'supersedes']]) {
      for (const other of b[field] ?? []) {
        const o = byId.get(other)
        if (!o) errors.push(`${b.id}.${field}: ${other} が正本に無い`)
        else if (!(o[back] ?? []).includes(b.id)) errors.push(`${b.id}.${field}: ${other} の ${back} に ${b.id} が無い`)
      }
    }
  }
  return errors
}

/** 今の本を売り場から外す予定（原稿の差し替え・販売停止） */
export const KINDLE_RETIRE_ACTIONS = ['replace-manuscript', 'unpublish']

/**
 * 廃止の順番の検査（純粋）: 販売中の本を外す予定（KINDLE_RETIRE_ACTIONS）は、置き換える巻（supersededBy）の公開の後でなければならない。
 * 販売中の本は売れているので、新しい巻を全部出してから外す（2026-11-29 運営者の指示）。
 * 置き換える巻は live か、公開の予定（publish）がその日より前にあること。
 * @param {Array} books catalog の配列
 * @returns {string[]} 問題の一覧
 */
export function retireOrderErrors(books) {
  const byId = new Map((books ?? []).map((b) => [b.id, b]))
  const errors = []
  for (const b of books ?? []) {
    if (b.status !== 'live') continue
    for (const plan of plansOf(b).filter((p) => KINDLE_RETIRE_ACTIONS.includes(p.action) && !planDone(b, p))) {
      for (const id of b.supersededBy ?? []) {
        const n = byId.get(id)
        if (!n || n.status === 'live') continue
        const pub = plansOf(n).find((p) => p.action === 'publish')?.date
        if (!pub) errors.push(`${b.id} の ${plan.action}（${plan.date}）: 置き換える ${id} に公開の予定が無い`)
        else if (pub >= plan.date) errors.push(`${b.id} の ${plan.action}（${plan.date}）: 置き換える ${id} の公開（${pub}）より後にする`)
      }
    }
  }
  return errors
}

/**
 * spec.json の sources を、収録記事の一覧（パス・見出し・字数）にする（純粋）。
 * 見出しは frontmatter の title、無ければ最初の # 見出し、無ければファイルのパス。字数は frontmatter を除いた本文の文字数
 * @param {{sources?: string[]}|null} spec
 * @param {(rel: string) => string|null} readText リポジトリ相対パスの本文を返す（無ければ null）
 */
export function specContents(spec, readText) {
  return (spec?.sources ?? []).map((rel) => {
    const text = readText(rel)
    if (text == null) return { path: rel, heading: rel, chars: 0, missing: true }
    const fm = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text)
    const body = fm ? text.slice(fm[0].length) : text
    const title = fm && /^title:\s*["']?(.+?)["']?\s*$/m.exec(fm[1])?.[1]
    const h = /^#\s+(.+)$/m.exec(body)?.[1]
    return { path: rel, heading: (title || h || rel).trim(), chars: body.replace(/\s/g, '').length, missing: false }
  })
}

/**
 * 1 冊の月ごとの受取（royalties.json の全月・同じ bookId の行は合算）と累計（純粋）
 * @returns {{ months: Array<{month: string, ebook: number, kenp: number, royalty: number, estimated: boolean}>, total: number }}
 */
export function royaltyHistoryOf(bookId, royaltiesJson) {
  const months = []
  for (const month of Object.keys(royaltiesJson?.months ?? {}).sort()) {
    const m = royaltiesJson.months[month]
    const rows = (m.books ?? []).filter((r) => r.bookId === bookId)
    if (!rows.length) continue
    const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0)
    months.push({ month, ebook: sum('ebook'), kenp: sum('kenp'), royalty: sum('royalty'), estimated: Boolean(m.estimated) })
  }
  return { months, total: months.reduce((s, m) => s + m.royalty, 0) }
}

/** 商品の配列から Kindle 書籍の行を order の順に取り出す（純粋） */
export function kindleBooksOf(products) {
  return (products ?? []).filter((p) => p.channel === 'kindle').sort((a, b) => a.order - b.order).map((p) => p.catalog)
}

/**
 * 書籍の行の配列を返す。root を渡すとその木の正本を読む（テスト用）。
 * 正本が無い・壊れているときは throw（呼び手が ok:false にする）。0 冊の扱いは呼び手が決める（検査は「検査不成立」で止める）。
 */
export function loadKindleCatalog(root = REPO_ROOT) {
  const parsed = JSON.parse(readFileSync(join(root, KINDLE_CATALOG_SOURCE), 'utf8'))
  if (!Array.isArray(parsed.products)) throw new Error(`${KINDLE_CATALOG_SOURCE}: products が配列でない`)
  return kindleBooksOf(parsed.products)
}

/** 正本が無ければ空配列（集計で「Kindle 無し」として扱う読み手向け）。壊れていれば throw */
export function loadKindleCatalogIfPresent(root = REPO_ROOT) {
  return existsSync(join(root, KINDLE_CATALOG_SOURCE)) ? loadKindleCatalog(root) : []
}

/**
 * 純粋: book → repo 相対パス群。
 *  - epub/cover: 値は "kindle-dist/<id>.epub" の形 → `scripts/` + 値（全冊が private R2 の kindle-dist。A 系は 2026-11-20 に合流）。
 *  - buildSpec: そのまま（'content/kindle/books/<id>/spec.json'）。テーマ駆動の A 系は null。
 */
export function artifactRelPaths(book) {
  const withPrefix = (v) => (v ? `scripts/${v}` : null)
  return {
    epub: withPrefix(book.epub),
    cover: withPrefix(book.cover),
    buildSpec: book.buildSpec || null,
  }
}

/** spec 駆動または theme 駆動の決定的な再ビルド経路があるか。 */
export function hasBuildRecipe(book) {
  return Boolean(book.buildSpec || (book.builder && book.buildTheme))
}

/** fs 検査: 冊ごとの実体確認。存在しない実体は exists:false（推測で埋めない）。 */
export function inspectKindleInventory(books) {
  return books.map((book) => {
    const rel = artifactRelPaths(book)
    const abs = (r) => (r ? join(REPO_ROOT, r) : null)
    const fileInfo = (r) => {
      const p = abs(r)
      if (!p || !existsSync(p)) return { rel: r, exists: false, bytes: 0 }
      const st = statSync(p)
      return { rel: r, exists: st.isFile(), bytes: st.isFile() ? st.size : 0 }
    }
    return {
      id: book.id,
      epub: fileInfo(rel.epub),
      cover: fileInfo(rel.cover),
      buildSpec: rel.buildSpec ? fileInfo(rel.buildSpec) : null,
      rebuildable: hasBuildRecipe(book),
    }
  })
}

/**
 * 純粋: spec JSON オブジェクトから原稿ソースの repo 相対パス配列を抽出。
 * sources は文字列配列（B-G 系とも実測で確認済み）。frontMatter キーも入力に含める。
 */
export function specInputPaths(spec) {
  if (!spec) return []
  const out = []
  if (Array.isArray(spec.sources)) {
    for (const s of spec.sources) if (typeof s === 'string') out.push(s)
  }
  if (typeof spec.frontMatter === 'string') out.push(spec.frontMatter)
  return out
}

/** A系（spec 無し）の入力パス。THEMES はコード内定数なので builder ファイル自体を入力とみなす。 */
const A_SERIES_INPUTS = ['src/config/civil-1-exam-questions.json']

/** builder の共有レンダラ（essay 系のみ）。pe1/takuitsu は自前実装のため対象外。 */
const SHARED_RENDERER = 'scripts/lib/kindle-md.mjs'

/**
 * 純粋: git log テキスト（`git log --name-only --pretty=format:%cI`）→ Map<path, 最新commit日ISO>。
 * newest-first を前提に「まだ無いキーだけ set」する（初出 = 最新）。
 */
export function buildPathDateMap(gitLogText) {
  const map = new Map()
  if (!gitLogText) return map
  let currentDate = null
  const ISO_RE = /^\d{4}-\d{2}-\d{2}T/
  for (const line of gitLogText.split('\n')) {
    const t = line.trim()
    if (!t) continue
    if (ISO_RE.test(t)) {
      currentDate = t
      continue
    }
    const p = t.replace(/\\/g, '/')
    if (currentDate && !map.has(p)) map.set(p, currentDate)
  }
  return map
}

/**
 * 純粋: 作った EPUB の日付の下限。git log は使わない（EPUB は git の追跡から外れて private R2 へ移ったので、
 * git 上の日付は最後に追跡されていた 2026-10-12 で止まり、全冊が偽の stale になる: DN-1339）。
 *
 * 採用した源 = 商品の正本の `book.uploaded.epub`（{ sha256, at }。KDP へ上げた EPUB の記録）。
 * 上げた時点でその EPUB は存在したので、今の EPUB は少なくとも `at` 以降に作られている（日付の下限）。
 * `exact` は「R2 台帳 `.claude/state/assets/manifest.json` の kindle-dist の行の sha256 が記録と同じ」
 * = 今の EPUB がまさに上げた物（日付が下限でなく確定）。実測では上げたあとに作り直した冊が多く、一致は少ない。
 * 台帳の `verifiedAt` は同期の実行時刻で変更日ではなく使わない。git 履歴から sha256 の変更日を掘る案は
 * 管理画面の読み込みが重くなるので採らない。記録が無い冊（未提出）は null（= 日付を言えない）。
 */
export function builtEpubDate(book, currentEpubSha) {
  const up = book?.uploaded?.epub
  const epubPath = artifactRelPaths(book).epub
  if (!up?.at || !epubPath) return null
  const current = currentEpubSha?.get(epubPath)
  return { at: up.at, exact: Boolean(current && up.sha256 && current === up.sha256) }
}

const ts = (iso) => Date.parse(iso)

/**
 * 純粋: 鮮度推定。各冊について epubDate = builtEpubDate（上記）、
 * inputDates = max(spec の sources ∪ buildSpec 自身 ∪ front-matter ∪ builder パス。git log の最新 commit 日)。
 *  - 入力が epubDate 以前 → fresh（EPUB は少なくともその後に作られている）
 *  - 入力が epubDate より新しい → EPUB が上げた物と同じ(exact)なら stale。作り直した可能性があれば日付が言えないので unknown
 *  - 作った記録が無い・input が 1 つも map に無い → unknown（偽の stale にも緑にもしない）
 * 日付は時差つきの文字列なので Date.parse で比べる。
 *
 * @param {Array} books catalog.books
 * @param {Map<string,string>} pathDateMap buildPathDateMap の結果（原稿・spec・builder の日付に使う）
 * @param {(specRelPath: string) => object|null} readSpec spec ファイルを読む関数（呼び手が注入・fs アクセスを分離）
 * @param {Map<string,string>} currentEpubSha repo 相対の EPUB パス → 今の sha256（R2 台帳の kindle-dist の行）
 */
export function estimateFreshness(books, pathDateMap, readSpec, currentEpubSha = new Map()) {
  const perBook = {}
  const staleIds = []
  const unknownIds = []
  for (const book of books) {
    const rel = artifactRelPaths(book)
    const built = builtEpubDate(book, currentEpubSha)
    const epubDate = built?.at

    let inputPaths = []
    if (rel.buildSpec) {
      const spec = readSpec(rel.buildSpec)
      inputPaths = [...specInputPaths(spec), rel.buildSpec]
    } else {
      inputPaths = [...A_SERIES_INPUTS]
    }
    if (book.builder) inputPaths.push(book.builder)
    if (book.builder === 'scripts/build/build-essay-kindle.mjs') inputPaths.push(SHARED_RENDERER)

    const inputDates = inputPaths.map((p) => pathDateMap.get(p)).filter(Boolean)
    const latestInputDate = inputDates.length ? inputDates.reduce((a, b) => (ts(a) > ts(b) ? a : b)) : undefined

    let freshness
    if (!epubDate || !latestInputDate) {
      freshness = 'unknown'
      unknownIds.push(book.id)
    } else if (ts(latestInputDate) > ts(epubDate)) {
      if (built.exact) {
        freshness = 'stale'
        staleIds.push(book.id)
      } else {
        freshness = 'unknown'
        unknownIds.push(book.id)
      }
    } else {
      freshness = 'fresh'
    }
    perBook[book.id] = { freshness, epubDate: epubDate ?? null, latestInputDate: latestInputDate ?? null }
  }
  return { staleIds, unknownIds, perBook }
}

/**
 * 純粋: 対象期間の末日（YYYY-MM-DD）までに LIVE だった doboku-note 書籍 ID。KDP 月次台帳の「全冊取得」判定の母数。
 * 期間後に出版された本を母数へ入れると、取得済みの月が永久に不足扱いになる（2026-09-24 出版の h-01 で
 * 8 月分が 45/46 冊と偽 FAIL した）。publishedDate が無い LIVE 本は出版日を確認できないので母数に残す。
 * 利用: check-kdp-report-freshness（取得停止の監視）と business-direction（事業 KPI の完全性）。
 */
export function kdpLiveBookIdsAsOf(books, endDate) {
  return (books ?? [])
    .filter((book) => book?.status === 'live' && (!book.publishedDate || book.publishedDate <= endDate))
    .map((book) => book.id)
}

/**
 * royalties JSON（無ければ null）と catalog を join。最新月 = Object.keys(months) の max。
 * estimated / caveat / fetchedAt は必ず素通しする（推計であることを画面から隠さない）。
 */
export function joinRoyalties(books, royaltiesJson) {
  if (!royaltiesJson || !royaltiesJson.months || Object.keys(royaltiesJson.months).length === 0) {
    return { ok: false }
  }
  const monthKeys = Object.keys(royaltiesJson.months).sort()
  const month = monthKeys[monthKeys.length - 1]
  const m = royaltiesJson.months[month]
  const byId = new Map(books.map((b) => [b.id, b]))
  // KDP レポートは複数サイト共用口座の全書籍を返す。catalog にある doboku-note 書籍だけを
  // 集計し、口座合計をサイト売上として表示しない。
  // KDP レポート由来の books[] は同一 bookId が複数行に分かれることがある
  // （マーケットプレイス別内訳等・未マージのまま供給される。2026-08-28 実測: e-01 が2行）。
  // bookId で合算する（合計値は変えず、表示上の重複行と React key 衝突を防ぐ）。
  const merged = new Map()
  for (const b of m.books || []) {
    if (!b.bookId || !byId.has(b.bookId)) continue
    const prev = merged.get(b.bookId)
    if (prev) {
      prev.ebook += b.ebook || 0
      prev.print += b.print || 0
      prev.kenp += b.kenp || 0
      prev.royalty += b.royalty || 0
    } else {
      merged.set(b.bookId, {
        bookId: b.bookId, title: b.title,
        ebook: b.ebook || 0, print: b.print || 0, kenp: b.kenp || 0, royalty: b.royalty || 0,
      })
    }
  }
  const perBook = [...merged.values()].map((b) => ({ ...b, inCatalog: true }))
  const total = perBook.reduce((sum, book) => ({
    bookCount: sum.bookCount + 1,
    ebook: sum.ebook + book.ebook,
    print: sum.print + book.print,
    kenp: sum.kenp + book.kenp,
    royalty: sum.royalty + book.royalty,
  }), { bookCount: 0, ebook: 0, print: 0, kenp: 0, royalty: 0 })
  return {
    ok: true,
    month,
    fetchedAt: m.fetchedAt ?? null,
    estimated: Boolean(m.estimated),
    caveat: royaltiesJson.caveat ?? null,
    total,
    accountTotal: m.total ?? null,
    accountKenpPagesRead: m.kenpPagesRead ?? null,
    perBook,
  }
}

/**
 * 純粋: sync-kindle-dist.mjs の対象選定ロジック（spec/theme のビルド経路を持つ本・id 無指定時は
 * live/in_review を上書きしない保護ガード）。id を明示すれば status を問わず対象にする。
 *
 * @param {Array} books catalog.books
 * @param {string[]} ids 明示指定された id（空配列なら全冊モード）
 * @returns {{targets: Array, skipped: Array}} targets=再ビルド対象、skipped=保護のため除外した冊
 */
export function selectSyncTargets(books, ids) {
  const candidates = books.filter(hasBuildRecipe)
  if (ids.length) {
    return { targets: candidates.filter((b) => ids.includes(b.id)), skipped: [] }
  }
  const skipped = candidates.filter((b) => b.status !== 'ready')
  const targets = candidates.filter((b) => b.status === 'ready')
  return { targets, skipped }
}

/** 表紙の配信 URL（media route 経由）。実在しないものは null にする（推測で埋めない）。 */
export function coverMediaUrl(book) {
  const rel = artifactRelPaths(book)
  if (!rel.cover) return null
  const abs = join(REPO_ROOT, rel.cover)
  if (!existsSync(abs)) return null
  if (rel.cover.startsWith('scripts/kindle-dist/')) return `/media/kindle/${basename(rel.cover)}`
  return null
}

/** R2 台帳（manifest.json の entries）→ Map<repo 相対の EPUB パス, sha256>。kindle-dist の .epub の行だけ。 */
export function epubShaMapFromManifest(entries) {
  const map = new Map()
  for (const [path, row] of Object.entries(entries ?? {})) {
    if (path.startsWith('scripts/kindle-dist/') && path.endsWith('.epub') && row?.sha256) map.set(path, row.sha256)
  }
  return map
}
