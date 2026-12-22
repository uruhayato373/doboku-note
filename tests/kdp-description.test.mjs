/** 内容紹介の差し替え（kdp-publish --update-description）が、同じ文を同じと、違う文を違うと読めるか（DN-1314）。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs'
import { descriptionToHtml, descriptionLines } from '../scripts/lib/kdp-common.mjs'

const TEXT = '1段落目「A & B」。\n\n【特長】\n・一つ目\n・二つ目'

test('空行は段落、改行は行になる', () => {
  assert.equal(descriptionToHtml('あ\nい\n\nう'), '<p>あ<br>い</p><p>う</p>')
})

test('編集欄が足す改行・&nbsp;・実体参照・タグの書き方の違いは差にしない', () => {
  const editor = '<p>1段落目「A &amp; B」。</p>\n\n<p>【特長】<br />\n・一つ目<br />\n・二つ目&nbsp;</p>\n'
  assert.deepEqual(descriptionLines(editor), descriptionLines(descriptionToHtml(TEXT)))
  assert.deepEqual(descriptionLines(editor), ['1段落目「A & B」。', '【特長】', '・一つ目', '・二つ目'])
})

test('1 字でも違えば差になる', () => {
  assert.notDeepEqual(descriptionLines(descriptionToHtml(TEXT.replace('二つ目', '三つ目'))), descriptionLines(descriptionToHtml(TEXT)))
})

test('入稿メモの内容紹介に、採点の中身を断定する言い方が無い', () => {
  const { books } = JSON.parse(readFileSync(join(REPO_ROOT, 'config/kdp-memo.json'), 'utf8'))
  const texts = Object.entries(books).flatMap(([id, b]) => [[id, b.description], [id, b.liveDescription]]).filter(([, t]) => t)
  assert.ok(texts.length >= Object.keys(books).length)
  for (const [id, t] of texts) assert.doesNotMatch(t, /採点者が(評価|見る)|採点者視点|採点ポイント|加点され|減点され/, id)
})
