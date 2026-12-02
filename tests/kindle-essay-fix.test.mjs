import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dropBlocks, fixCharCounts, insertExamFigures } from '../scripts/lib/kindle-essay-fix.mjs'

test('図は設問の末尾に入り、図が無い旨の注記は消える', () => {
  const md = ['**II-2-1** 模式図に示す。', '', '1. 述べよ。', '', '〔図（模式図）省略〕', '', '**II-2-2** 次の設問。', '', '---'].join('\n')
  const out = insertExamFigures(md, [{ question: 'II-2-1', tokens: ['KFIG0'] }])
  assert.ok(!out.includes('省略'))
  assert.ok(out.indexOf('KFIG0') > out.indexOf('述べよ') && out.indexOf('KFIG0') < out.indexOf('**II-2-2**'))
})

test('原稿の図の目印（模式図の見出し・問題PDFの案内）も消える。本文の「模式図に示す」は残る', () => {
  const md = ['**II-2-1** 模式図に示す。', '', '【模式図】', '', '（断面図は、問題PDFの2ページに掲載されています。幅30m（共同溝）。）', '', '**II-2-2** 次の設問。'].join('\n')
  const out = insertExamFigures(md, [{ question: 'II-2-1', tokens: ['KFIG0'] }])
  assert.ok(out.includes('模式図に示す') && !out.includes('【模式図】') && !out.includes('問題PDF'))
})

test('図を入れる設問が無ければ投げる', () => {
  assert.throws(() => insertExamFigures('本文', [{ question: 'II-2-9', tokens: ['KFIG0'] }]), /II-2-9/)
})

test('見出しの字数は本文の実際の字数になる。まとめの見出しと答案用紙の後ろの字数は外す', () => {
  const md = ['## フル模範解答（各約300字）', '### II-1-1（約100字）', '**1. 項目**', 'あ'.repeat(200), '---', '（答案用紙3枚以内・約1,570字）', '答案用紙1枚（約600字）'].join('\n')
  const out = fixCharCounts(md).split('\n')
  assert.equal(out[0], '## フル模範解答')
  assert.equal(out[1], '### II-1-1（約200字）')
  assert.equal(out[5], '（答案用紙3枚以内）')
  assert.equal(out[6], '答案用紙1枚（約600字）')
})

test('導入の行は、続く箇条書きごと落とす。ほかの箇条書きは残す', () => {
  const out = dropBlocks(['改訂ポイントを反映しています。', '', '- 一つ目', '- 二つ目', '', '本文', '- 残る'].join('\n'), ['改訂ポイント'])
  assert.ok(!out.includes('一つ目') && out.includes('本文') && out.includes('- 残る'))
})
