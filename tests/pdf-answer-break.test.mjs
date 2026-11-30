import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import matter from 'gray-matter'
import { pdfBreaks, markPdfBreaks } from '../scripts/lib/pdf-answer-break.mjs'
import { extract } from '../scripts/lib/magazine-extract.mjs'
import { listFiles } from '../scripts/lib/fs-walk.mjs'
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs'

/** 全 spec の記事（本文は frontmatter を除いたもの） */
function* articles() {
  for (const spec of listFiles(join(REPO_ROOT, 'content'), { match: (_p, name) => /^magazine-pdf.*\.json$/.test(name) })) {
    const json = JSON.parse(readFileSync(spec, 'utf8'))
    for (const article of json.articles) {
      const src = join(REPO_ROOT, json.srcDir, article.src)
      yield { src, article, content: matter(readFileSync(src, 'utf8')).content.replace(/\r/g, '') }
    }
  }
}

test('解答の前で改ページし、2 組目の問題も改ページする', () => {
  assert.deepEqual(pdfBreaks(['予想問題1', 'II-1', 'フル模範解答', '予想問題2', 'フル模範解答']), [
    { index: 2, kind: 'answer' },
    { index: 3, kind: 'problem' },
    { index: 4, kind: 'answer' },
  ])
})

test('問題の見出しが無い答案だけの記事は分けない', () => {
  assert.deepEqual(pdfBreaks(['〔工事概要〕', '想定工事①', '品質管理']), [])
})

test('HTML の解答の見出しに改ページと帯の class が付く', () => {
  const html = markPdfBreaks('<h2>試験問題</h2><p>x</p><h2>フル模範解答</h2>')
  assert.equal(html, '<h2>試験問題</h2><p>x</p><h2 class="page-top answer-head">フル模範解答</h2>')
})

test('全 spec の include の始まりと終わりが、今の記事の見出しに当たる', () => {
  const broken = []
  for (const { src, article, content } of articles()) {
    try { extract(content, article) } catch (e) { broken.push(`${src}: ${e.message}`) }
  }
  assert.deepEqual(broken, [])
})

test('試験問題・予想問題を載せる全記事で、解答の前に改ページが入る', () => {
  let checked = 0
  const missing = []
  for (const { src, article, content } of articles()) {
      const { md } = extract(content, article)
      const heads = [...md.matchAll(/^## (.*)$/gm)].map((m) => m[1])
      const problem = heads.findIndex((h) => /^(試験問題|予想問題(?!と)|令和.+（試験問題)/.test(h))
      if (problem < 0 || problem === heads.length - 1) continue
      checked++
      if (!pdfBreaks(heads).some((b) => b.kind === 'answer')) missing.push(src)
  }
  assert.ok(checked > 300, `検査した記事が少なすぎる（${checked}）`)
  assert.deepEqual(missing, [])
})
