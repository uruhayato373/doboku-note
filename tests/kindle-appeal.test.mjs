import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appealPageMd, takeAppeal } from '../scripts/lib/kindle-appeal.mjs'

const CHAPTER = `# 技術士 建設部門｜必須科目 I R07 模範解答

**令和8年度の改訂コンピテンシーに対応した模範解答です。**

**こんな人に向けた章です**

- 令和7年度を受験する方
- 論述の骨格を探している方

**この章でわかること**

- 解答対象となる設問全文（記事内に再掲）
- 問題文＋フル模範解答を印刷できる**PDF付き**

---

## 試験問題`

test('takeAppeal: 章の冒頭の「こんな人」「わかること」を抜き、note 専用の項目（PDF）は落とす', () => {
  const { md, forWhom, learn } = takeAppeal(CHAPTER)
  assert.deepEqual(forWhom, ['令和7年度を受験する方', '論述の骨格を探している方'])
  assert.deepEqual(learn, ['解答対象となる設問全文（章内に再掲）'])
  assert.ok(!md.includes('こんな人') && !md.includes('わかること') && !md.includes('PDF'))
  assert.ok(md.includes('改訂コンピテンシー') && md.includes('## 試験問題'))
})

test('appealPageMd: 章ごとに対象と内容を並べ、項目が無ければ null', () => {
  const md = appealPageMd([{ label: '必須科目I', forWhom: ['A'], learn: ['B'] }, { label: '選択科目II', forWhom: [], learn: [] }])
  assert.ok(md.startsWith('# この本でわかること'))
  assert.ok(md.includes('## 第1章　必須科目I') && !md.includes('第2章'))
  assert.equal(appealPageMd([{ label: 'x', forWhom: [], learn: [] }]), null)
  // 章に「こんな人」が無い本は spec.forWhom を先頭に出す
  assert.ok(appealPageMd([{ label: 'x', forWhom: [], learn: ['L'] }], ['W']).includes('**こんな人に**'))
})

test('本全体の learn を指定すると、章ごとの項目を載せず 1 ページにする（複数年度の本）', () => {
  const md = appealPageMd([{ label: 'R03', forWhom: ['令和3年度を受験予定の方'], learn: ['章の項目'] }], ['この科目の受験者'], ['3年分の模範解答'])
  assert.ok(md.includes('この科目の受験者') && md.includes('3年分の模範解答'))
  assert.ok(!md.includes('受験予定') && !md.includes('章の項目'))
})
