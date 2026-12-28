import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildKindlePopPrompt, kindleRatioOk, popCatalogErrors, popErrors, popSceneErrors, popTexts, DEFAULT_FOOTER } from '../scripts/lib/kindle-pop-cover.mjs'
import { loadKindleCatalog } from '../scripts/lib/kindle-catalog.mjs'
import { examPalette, loadImageRules } from '../scripts/lib/image-rules.mjs'
import { KINDLE_BOOKS_ROOT, REPO_ROOT } from '../scripts/lib/repository-paths.mjs'

const POP = {
  exam: 'pe-construction', kicker: '技術士 建設部門 第二次試験', title: '道路', titleSub: '模範解答集',
  badge: ['R3〜R8', '6年分'], redBand: '令和8年度 本試験まで収録', navyBand: '全18本 フル模範解答',
  scene: '高架道路の現場', reference: 'scripts/kindle-dist/c-05.jpg',
}

test('生成指示に描く文字が全部入り、先生と画風は共通ルールから来る', () => {
  const rules = loadImageRules(REPO_ROOT)
  const prompt = buildKindlePopPrompt(POP, rules, examPalette('pe-construction', REPO_ROOT))
  for (const text of popTexts(POP)) assert.ok(prompt.includes(`「${text}」`), text)
  assert.ok(prompt.includes(rules.teacher.identity))
  assert.ok(prompt.includes(rules.formats.kindle.frame))
  assert.ok(prompt.includes('#33356B'))
  assert.ok(popTexts(POP).includes(DEFAULT_FOOTER))
})

test('誤った絵になりやすい題材は生成の前に止め、「描かない」の指定は通す（DN-1571）', () => {
  assert.match(popSceneErrors({ scene: '現場でスランプ試験をする人' })[0], /スランプ試験/)
  assert.deepEqual(popSceneErrors({ scene: '橋台の現場。スランプ試験、ポンプ車は描かない' }), [])
})

test('必須の文言が欠けた pop は生成しない', () => {
  assert.deepEqual(popErrors(POP), [])
  const { redBand: _r, ...noRed } = POP
  assert.ok(popErrors(noRed).some((e) => e.includes('redBand')))
  assert.ok(popErrors({ ...POP, badge: ['R3〜R8'] }).some((e) => e.includes('badge')))
  assert.throws(() => buildKindlePopPrompt(noRed, loadImageRules(REPO_ROOT), 'x'))
})

test('表紙の文字が台帳の書名と食い違う pop は、Codex に頼む前に止める（2026-11-29 の作り直しの再発防止）', () => {
  const book = { title: '技術士第一次試験 過去問完全解説【令和元年度 基礎・適性・専門（建設部門）】', subtitle: '令和元年度 基礎・適性・専門 全80問' }
  const pop = { ...POP, kicker: '過去問完全解説', title: '技術士 第一次試験', titleSub: '基礎・適性・専門', badge: ['令和元', '3科目'], redBand: '令和元年度 本試験の全問を収録', navyBand: '基礎・適性・専門 全80問' }
  assert.deepEqual(popCatalogErrors(pop, book), [])
  // 元の本の文字が残った例
  assert.ok(popCatalogErrors({ ...pop, badge: ['令和', '合本'] }, book).some((e) => e.includes('合本')))
  assert.ok(popCatalogErrors({ ...pop, titleSub: '基礎科目', navyBand: '基礎科目 全35問' }, book).some((e) => e.includes('科目の範囲')))
  assert.ok(popCatalogErrors({ ...pop, badge: ['令和2', '3科目'] }, book).some((e) => e.includes('令和2')))
  assert.ok(popCatalogErrors({ ...pop, navyBand: '基礎・適性・専門 全70問' }, book).some((e) => e.includes('全70問')))
  assert.ok(popCatalogErrors({ ...pop, title: '技術士 第二次試験' }, book).some((e) => e.includes('pop.title')))
  assert.ok(popCatalogErrors({ ...pop, badge: ['令和元', '上巻'] }, book).some((e) => e.includes('上巻')))
  // 範囲の書名は、範囲の中の年度なら通す
  assert.deepEqual(popCatalogErrors({ ...POP, badge: ['令和8', '6年分'] }, { title: '技術士 建設部門 道路 模範解答集', subtitle: '令和3〜8年度' }), [])
  assert.ok(popCatalogErrors(POP, null).length)
})

test('未提出の巻（draft・ready）の表紙の文字は台帳の書名と食い違わない', () => {
  let checked = 0
  const bad = []
  for (const book of loadKindleCatalog().filter((b) => b.status === 'draft' || b.status === 'ready')) {
    const file = join(KINDLE_BOOKS_ROOT, book.id, 'cover.json')
    if (!existsSync(file)) continue
    const { pop } = JSON.parse(readFileSync(file, 'utf8'))
    if (!pop) continue
    checked++
    const errors = popCatalogErrors(pop, book)
    if (errors.length) bad.push(`${book.id}: ${errors.join(' / ')}`)
  }
  assert.ok(checked > 0, '照合した巻が 0')
  assert.deepEqual(bad, [])
})

test('縦横比が 5:8 から 1% を超えて外れた原本は採用しない', () => {
  assert.equal(kindleRatioOk(992, 1586), true)
  assert.equal(kindleRatioOk(1024, 1536), false)
})

test('adoptedImage のある表紙 spec は pop を持ち、制作記録が実在する', () => {
  let checked = 0
  for (const name of readdirSync(KINDLE_BOOKS_ROOT).filter((d) => existsSync(join(KINDLE_BOOKS_ROOT, d, 'cover.json')))) {
    const spec = JSON.parse(readFileSync(join(KINDLE_BOOKS_ROOT, name, 'cover.json'), 'utf8'))
    if (!spec.adoptedImage) continue
    checked += 1
    assert.deepEqual(popErrors(spec.pop), [], `${name}: pop の欠け`)
    assert.ok(readFileSync(join(REPO_ROOT, spec.adoptedImage), 'utf8').length > 0, `${name}: 制作記録が無い`)
  }
  assert.ok(checked > 0, '採用済みの表紙が 0 件（検査不成立）')
})
