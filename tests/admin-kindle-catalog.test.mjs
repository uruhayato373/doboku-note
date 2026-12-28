import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  artifactRelPaths,
  buildPathDateMap,
  estimateFreshness,
  epubShaMapFromManifest,
  hasBuildRecipe,
  joinRoyalties,
  specInputPaths,
} from '../scripts/lib/kindle-catalog.mjs'

/**
 * scripts/lib/kindle-catalog.mjs（admin の販売状態（Kindle タブ） が読む唯一の判定ロジック）の
 * 契約を固定する。pure 関数だけを対象に fixture で検証する（fs/git アクセスは対象外）。
 */

test('artifactRelPaths: kindle-dist の値は scripts/ 直下として解決する', () => {
  const rel = artifactRelPaths({
    id: 'e-01', epub: 'kindle-dist/e-01.epub', cover: 'kindle-dist/e-01.jpg',
    buildSpec: 'content/kindle/books/e-01/spec.json',
  })
  assert.deepEqual(rel, {
    epub: 'scripts/kindle-dist/e-01.epub',
    cover: 'scripts/kindle-dist/e-01.jpg',
    buildSpec: 'content/kindle/books/e-01/spec.json',
  })
})

test('artifactRelPaths: A系(buildSpec無し)も kindle-dist に置き、buildSpec は null', () => {
  const rel = artifactRelPaths({
    id: 'A-00', epub: 'kindle-dist/a-00.epub', cover: 'kindle-dist/a-00.jpg', buildSpec: undefined,
  })
  assert.deepEqual(rel, {
    epub: 'scripts/kindle-dist/a-00.epub',
    cover: 'scripts/kindle-dist/a-00.jpg',
    buildSpec: null,
  })
})

test('hasBuildRecipe: spec駆動とA系theme駆動を再ビルド可能と判定する', () => {
  assert.equal(hasBuildRecipe({ builder: 'scripts/build.mjs', buildSpec: 'scripts/spec.json' }), true)
  assert.equal(hasBuildRecipe({ builder: 'scripts/build/build-takuitsu-reconstruct.mjs', buildTheme: 'anzen' }), true)
  assert.equal(hasBuildRecipe({ builder: 'scripts/build.mjs' }), false)
})

test('specInputPaths: sources(文字列配列) と frontMatter を repo 相対パスとして抽出する', () => {
  const spec = {
    sources: ['content/site/a/article.mdx', 'content/site/b/article.mdx'],
    frontMatter: 'content/kindle/books/g-01/front-matter.md',
  }
  assert.deepEqual(specInputPaths(spec), [
    'content/site/a/article.mdx',
    'content/site/b/article.mdx',
    'content/kindle/books/g-01/front-matter.md',
  ])
})

test('specInputPaths: spec が null/sources 欠如でも空配列を返し throw しない', () => {
  assert.deepEqual(specInputPaths(null), [])
  assert.deepEqual(specInputPaths({}), [])
})

test('buildPathDateMap: newest-first の git log から「初出=最新」を維持する（同一pathの重複は先勝ち）', () => {
  const log = [
    '2026-08-28T10:00:00+09:00',
    'scripts/kindle-dist/e-01.epub',
    'content/site/a/article.mdx',
    '',
    '2026-08-20T10:00:00+09:00',
    'content/site/a/article.mdx', // 古い commit の同一 path。先に入った新しい日付を上書きしてはいけない
    'content/site/old-only.mdx',
    '',
  ].join('\n')
  const map = buildPathDateMap(log)
  assert.equal(map.get('scripts/kindle-dist/e-01.epub'), '2026-08-28T10:00:00+09:00')
  assert.equal(map.get('content/site/a/article.mdx'), '2026-08-28T10:00:00+09:00')
  assert.equal(map.get('content/site/old-only.mdx'), '2026-08-20T10:00:00+09:00')
})

test('buildPathDateMap: 空文字列/未定義は空 Map を返す', () => {
  assert.equal(buildPathDateMap('').size, 0)
  assert.equal(buildPathDateMap(undefined).size, 0)
})

const SHA = 'sha-current'
const bookWith = (id, uploadedAt, extra = {}) => ({
  id,
  epub: `kindle-dist/${id}.epub`,
  buildSpec: `content/kindle/books/${id}/spec.json`,
  builder: 'scripts/build/build-pe1-kindle.mjs',
  ...(uploadedAt ? { uploaded: { epub: { sha256: SHA, at: uploadedAt } } } : {}),
  ...extra,
})
const shaMap = (...ids) => new Map(ids.map((id) => [`scripts/kindle-dist/${id}.epub`, SHA]))
const OTHER = (id) => new Map([[`scripts/kindle-dist/${id}.epub`, 'other']])
const readSpec = () => ({ sources: ['content/site/a/article.mdx'] })
const dates = (articleDate) => new Map([
  // EPUB の git 日付は 2026-10-12 で止まっている（R2 移行後）。判定に使ってはいけない
  ['scripts/kindle-dist/e-01.epub', '2026-10-12T00:00:00+09:00'],
  ['content/site/a/article.mdx', articleDate],
  ['content/kindle/books/e-01/spec.json', '2026-08-01T00:00:00+09:00'],
  ['scripts/build/build-pe1-kindle.mjs', '2026-08-01T00:00:00+09:00'],
])

test('estimateFreshness: 原稿の変更より後に作った(上げた)EPUB は fresh（git 上の EPUB 日付に引きずられない）', () => {
  const r = estimateFreshness([bookWith('e-01', '2026-11-20T10:00:00+09:00')], dates('2026-11-10T00:00:00+09:00'), readSpec, shaMap('e-01'))
  assert.deepEqual(r.staleIds, [])
  assert.deepEqual(r.unknownIds, [])
  assert.equal(r.perBook['e-01'].freshness, 'fresh')
  assert.equal(r.perBook['e-01'].epubDate, '2026-11-20T10:00:00+09:00')
})

test('estimateFreshness: sha256 が不一致でも、原稿が上げた日より古ければ fresh（EPUB は少なくともそれ以降）', () => {
  const r = estimateFreshness([bookWith('e-01', '2026-11-20T10:00:00+09:00')], dates('2026-11-10T00:00:00+09:00'), readSpec, OTHER('e-01'))
  assert.equal(r.perBook['e-01'].freshness, 'fresh')
})

test('estimateFreshness: 今の EPUB が上げた物のままで、その後に原稿を変えた冊は stale', () => {
  const r = estimateFreshness([bookWith('e-01', '2026-11-10T10:00:00+09:00')], dates('2026-11-29T00:00:00+09:00'), readSpec, shaMap('e-01'))
  assert.deepEqual(r.staleIds, ['e-01'])
  assert.equal(r.perBook['e-01'].freshness, 'stale')
})

test('estimateFreshness: 上げたあとに作り直した可能性(sha256 不一致・台帳に無い)で原稿が新しければ unknown（偽の stale にしない）', () => {
  const book = bookWith('e-01', '2026-11-10T10:00:00+09:00')
  const rebuilt = estimateFreshness([book], dates('2026-11-29T00:00:00+09:00'), readSpec, OTHER('e-01'))
  assert.deepEqual(rebuilt.unknownIds, ['e-01'])
  assert.deepEqual(rebuilt.staleIds, [])
  const noLedger = estimateFreshness([book], dates('2026-11-29T00:00:00+09:00'), readSpec)
  assert.deepEqual(noLedger.unknownIds, ['e-01'])
})

test('estimateFreshness: 時差の違う日付も時刻で比べる（文字列比較しない）', () => {
  // 2026-11-20T00:30+09:00 = 11-19T15:30Z。原稿 11-19T20:00Z の方が新しい
  const r = estimateFreshness([bookWith('e-01', '2026-11-20T00:30:00+09:00')], dates('2026-11-19T20:00:00Z'), readSpec, shaMap('e-01'))
  assert.equal(r.perBook['e-01'].freshness, 'stale')
})

test('estimateFreshness: 作った記録が無い冊は unknown（git 上の EPUB 日付があっても stale にしない）', () => {
  const r = estimateFreshness([bookWith('e-01', null)], dates('2026-11-29T00:00:00+09:00'), readSpec, shaMap('e-01'))
  assert.deepEqual(r.staleIds, [])
  assert.deepEqual(r.unknownIds, ['e-01'])
})

test('estimateFreshness: 原稿の日付が分からない冊は unknown', () => {
  const r = estimateFreshness([bookWith('z-99', '2026-11-20T10:00:00+09:00')], new Map(), readSpec, shaMap('z-99'))
  assert.deepEqual(r.unknownIds, ['z-99'])
})

test('estimateFreshness: A系(buildSpec無し)は exam-questions.json と builder を入力とみなす', () => {
  const books = [{ id: 'a-00', epub: 'kindle-dist/a-00.epub', builder: 'scripts/build/build-takuitsu-reconstruct.mjs', uploaded: { epub: { sha256: SHA, at: '2026-08-01T00:00:00+09:00' } } }]
  const pathDateMap = new Map([
    ['src/config/civil-1-exam-questions.json', '2026-08-15T00:00:00+09:00'],
    ['scripts/build/build-takuitsu-reconstruct.mjs', '2026-08-01T00:00:00+09:00'],
  ])
  const { staleIds, perBook } = estimateFreshness(books, pathDateMap, () => null, shaMap('a-00'))
  assert.deepEqual(staleIds, ['a-00'])
  assert.equal(perBook['a-00'].latestInputDate, '2026-08-15T00:00:00+09:00')
})

test('estimateFreshness: essay builder は共有レンダラ kindle-md.mjs も入力に含める', () => {
  const books = [bookWith('c-01', '2026-08-20T00:00:00+09:00', { builder: 'scripts/build/build-essay-kindle.mjs' })]
  const pathDateMap = new Map([
    ['scripts/lib/kindle-md.mjs', '2026-08-25T00:00:00+09:00'], // renderer 更新のみが stale の原因
    ['content/kindle/books/c-01/spec.json', '2026-08-01T00:00:00+09:00'],
    ['scripts/build/build-essay-kindle.mjs', '2026-08-01T00:00:00+09:00'],
  ])
  const { staleIds } = estimateFreshness(books, pathDateMap, () => ({ sources: [] }), shaMap('c-01'))
  assert.deepEqual(staleIds, ['c-01'])
})

test('epubShaMapFromManifest: kindle-dist の .epub の行だけ拾う', () => {
  const m = epubShaMapFromManifest({
    'scripts/kindle-dist/a-01.epub': { sha256: 'x' },
    'scripts/kindle-dist/a-01.jpg': { sha256: 'y' },
    'content/note/a.epub': { sha256: 'z' },
  })
  assert.deepEqual([...m], [['scripts/kindle-dist/a-01.epub', 'x']])
})

test('joinRoyalties: 最新月を選び bookId で catalog と join し estimated/caveat を素通しする', () => {
  const books = [{ id: 'd-01' }, { id: 'd-02' }]
  const royalties = {
    caveat: '推計値・KENPは翌月確定',
    months: {
      '2026-06': { fetchedAt: '2026-07-01', estimated: false, total: { royalty: 100 }, books: [{ bookId: 'd-01', title: 'old', ebook: 1, print: 0, kenp: 0, royalty: 100 }] },
      '2026-07': { fetchedAt: '2026-08-01', estimated: true, total: { royalty: 1712 }, books: [{ bookId: 'd-01', title: 'A', ebook: 3, print: 0, kenp: 2, royalty: 900 }, { bookId: 'unknown-id', title: 'B', ebook: 1, print: 0, kenp: 0, royalty: 50 }] },
    },
  }
  const r = joinRoyalties(books, royalties)
  assert.equal(r.ok, true)
  assert.equal(r.month, '2026-07')
  assert.equal(r.estimated, true)
  assert.equal(r.caveat, '推計値・KENPは翌月確定')
  assert.equal(r.total.royalty, 900)
  assert.equal(r.accountTotal.royalty, 1712)
  const byId = Object.fromEntries(r.perBook.map((b) => [b.bookId, b]))
  assert.equal(byId['d-01'].inCatalog, true)
  assert.equal(byId['unknown-id'], undefined)
})

test('joinRoyalties: royalties が null/months 欠如なら ok:false を返す（空データを健全と言わない）', () => {
  assert.deepEqual(joinRoyalties([], null), { ok: false })
  assert.deepEqual(joinRoyalties([], {}), { ok: false })
  assert.deepEqual(joinRoyalties([], { months: {} }), { ok: false })
})

test('joinRoyalties: 同一 bookId が複数行に分かれていても合算し1行にする（React key 重複の再発防止）', () => {
  // 2026-08-28 実測: data/kdp/royalties.json の books[] に e-01 が2行（マーケットプレイス別内訳が
  // 未マージ）存在し、admin /content/kindle の一覧で React key 重複警告を引き起こした。
  const royalties = {
    months: {
      '2026-07': {
        total: { royalty: 67 },
        books: [
          { bookId: 'e-01', title: 'X', ebook: 0, print: 0, kenp: 67, royalty: 67 },
          { bookId: 'e-01', title: 'X', ebook: 0, print: 0, kenp: 0, royalty: 0 },
        ],
      },
    },
  }
  const r = joinRoyalties([{ id: 'e-01' }], royalties)
  assert.equal(r.perBook.length, 1)
  assert.equal(r.perBook[0].bookId, 'e-01')
  assert.equal(r.perBook[0].kenp, 67)
  assert.equal(r.perBook[0].royalty, 67)
})

// ---- 台帳の欄（2026-11-28: 予定・置き換え・収録記事・受取の推移）----
import {
  KINDLE_STATUSES, KINDLE_PLAN_ACTIONS, plansOf, nextPlanOf, supersedeErrors, retireOrderErrors, planDone, planState, specContents, royaltyHistoryOf,
} from '../scripts/lib/kindle-catalog.mjs'

test('plansOf は日付の順、nextPlanOf は済んでいない予定のうち最も早いもの', () => {
  const book = { plans: [{ action: 'reprice', date: '2027-03-01' }, { action: 'publish', date: '2026-12-01' }, { action: 'unpublish', date: '2027-05-01' }] }
  assert.deepEqual(plansOf(book).map((p) => p.date), ['2026-12-01', '2027-03-01', '2027-05-01'])
  assert.equal(nextPlanOf(book).date, '2026-12-01')
  assert.equal(nextPlanOf({ ...book, status: 'live' }).date, '2027-03-01', '出版済みの予定を遅れとして残さない')
  assert.equal(nextPlanOf({ status: 'unpublished', plans: [{ action: 'unpublish', date: '2026-12-07' }] }), null)
  assert.equal(nextPlanOf({}), null)
})

test('supersedeErrors: 相手が無い・逆向きの記録が無いものを出し、対応していれば 0 件', () => {
  const ok = [{ id: 'c-04', supersededBy: ['c-04-r03'] }, { id: 'c-04-r03', supersedes: ['c-04'] }]
  assert.deepEqual(supersedeErrors(ok), [])
  const bad = [{ id: 'c-04', supersededBy: ['c-04-r03', 'c-04-r99'] }, { id: 'c-04-r03' }]
  const errs = supersedeErrors(bad)
  assert.equal(errs.length, 2)
  assert.ok(errs.some((e) => e.includes('c-04-r99 が正本に無い')))
  assert.ok(errs.some((e) => e.includes('supersedes に c-04 が無い')))
})

test('retireOrderErrors: 販売中の本は、置き換える巻の公開より後でなければ外さない（新しい巻を全部出してから廃止する）', () => {
  const books = (retireDate, pub = '2027-03-01') => [
    { id: 'c-04', status: 'live', supersededBy: ['c-04-r03', 'c-04-r04'], plans: [{ action: 'replace-manuscript', date: retireDate }] },
    { id: 'c-04-r03', status: 'ready', supersedes: ['c-04'], plans: [{ action: 'publish', date: pub }] },
    { id: 'c-04-r04', status: 'live', supersedes: ['c-04'] },
  ]
  assert.deepEqual(retireOrderErrors(books('2027-03-15')), [])
  assert.ok(retireOrderErrors(books('2027-03-01'))[0].includes('c-04-r03 の公開（2027-03-01）より後'))
  assert.ok(retireOrderErrors(books('2027-02-01'))[0].includes('より後'))
  const noPlan = books('2027-03-15'); noPlan[1].plans = []
  assert.ok(retireOrderErrors(noPlan)[0].includes('公開の予定が無い'))
  // 販売停止済みの本・置き換え先が無い本は見ない
  assert.deepEqual(retireOrderErrors([{ id: 'A-00', status: 'unpublished', supersededBy: ['x'], plans: [{ action: 'unpublish', date: '2020-01-01' }] }]), [])
})

test('planDone / planState: 出版・販売停止・価格変更は台帳の状態で、差し替えは done で済みになる。済んでいない過去の予定は遅れ', () => {
  const pub = { action: 'publish', date: '2026-11-30' }
  assert.equal(planDone({ status: 'ready' }, pub), false)
  assert.equal(planDone({ status: 'in_review' }, pub), true)
  assert.equal(planDone({ status: 'unpublished' }, { action: 'unpublish', date: '2027-02-08' }), true)
  assert.equal(planDone({ priceJpy: 1650 }, { action: 'reprice', date: '2027-07-12', price: 1650 }), true)
  assert.equal(planDone({ status: 'live' }, { action: 'replace-manuscript', date: '2027-01-18' }), false)
  assert.equal(planDone({ status: 'live' }, { action: 'replace-manuscript', date: '2027-01-18', done: '2027-01-19' }), true)
  assert.equal(planState({ status: 'ready' }, pub, '2026-12-01'), 'overdue')
  assert.equal(planState({ status: 'ready' }, pub, '2026-11-29'), 'due')
  assert.equal(planState({ status: 'ready' }, pub, '2026-11-20'), 'planned')
  assert.equal(planState({ status: 'live' }, pub, '2026-12-01'), 'done')
  // 済んだ差し替えは、廃止の順番の検査から外れる
  const books = [
    { id: 'c-04', status: 'live', supersededBy: ['c-04-r03'], plans: [{ action: 'replace-manuscript', date: '2027-01-01', done: '2027-01-01' }] },
    { id: 'c-04-r03', status: 'ready', supersedes: ['c-04'], plans: [{ action: 'publish', date: '2027-03-01' }] },
  ]
  assert.deepEqual(retireOrderErrors(books), [])
})

test('specContents: 見出しは frontmatter の title → # 見出し → パス。字数は frontmatter を除いた空白以外の文字数', () => {
  const files = {
    'a.md': '---\ntitle: "令和3年度 問題III"\n---\n# 見出し\n本文 です',
    'b.md': '# 第一章\nあいう',
  }
  const rows = specContents({ sources: ['a.md', 'b.md', 'c.md'] }, (rel) => files[rel] ?? null)
  assert.deepEqual(rows.map((r) => r.heading), ['令和3年度 問題III', '第一章', 'c.md'])
  assert.equal(rows[0].chars, '#見出し本文です'.length)
  assert.equal(rows[2].missing, true)
  assert.deepEqual(specContents(null, () => null), [])
})

test('royaltyHistoryOf: 同じ月の同じ本の行を合算し、月の順に累計を出す', () => {
  const json = { months: {
    '2026-09': { estimated: false, books: [{ bookId: 'c-04', ebook: 795, kenp: 10, royalty: 805 }] },
    '2026-11': { estimated: true, books: [{ bookId: 'c-04', ebook: 1049, kenp: 0, royalty: 1049 }, { bookId: 'c-04', ebook: 0, kenp: 5, royalty: 5 }, { bookId: 'x', royalty: 1 }] },
  } }
  const h = royaltyHistoryOf('c-04', json)
  assert.deepEqual(h.months.map((m) => [m.month, m.royalty, m.estimated]), [['2026-09', 805, false], ['2026-11', 1054, true]])
  assert.equal(h.total, 1859)
  assert.deepEqual(royaltyHistoryOf('none', json), { months: [], total: 0 })
})

test('状態と予定の語彙: 正本の型が受け付ける値', () => {
  assert.ok(KINDLE_STATUSES.includes('draft') && KINDLE_STATUSES.includes('unpublished'))
  assert.deepEqual(KINDLE_PLAN_ACTIONS, ['publish', 'unpublish', 'reprice', 'select-enroll', 'replace-manuscript'])
})
