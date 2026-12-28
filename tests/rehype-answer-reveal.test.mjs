// 過去問の「解答・解説」の開閉に目印を付ける rehype プラグイン（src/lib/rehype-answer-reveal.ts・2026-11-26）。
// MDX の <details> は JSX のノードで届く。目印が付かないと解答のボタンと正答のバッジの見た目が出ない。
import process from 'node:process';
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

function run(tree, options = {}) {
  // tsx の読み込みでは default が名前空間に包まれることがあるので、どちらでも関数を取る
  const source = `import * as mod from './src/lib/rehype-answer-reveal.ts';
    const plugin = typeof mod.default === 'function' ? mod.default : mod.default.default;
    const tree = ${JSON.stringify(tree)};
    plugin(${JSON.stringify(options)})(tree);
    process.stdout.write(JSON.stringify(tree));`;
  return JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', source], { cwd: REPO_ROOT, encoding: 'utf8' }));
}

const text = (value) => ({ type: 'text', value });
const jsx = (name, children) => ({ type: 'mdxJsxFlowElement', name, attributes: [], children });
const el = (tagName, children) => ({ type: 'element', tagName, properties: {}, children });

test('summary が「解答」で始まる details と、中の「正答：」の段落に目印を付ける（JSX のノード）', () => {
  const out = run({ type: 'root', children: [
    jsx('details', [jsx('summary', [text('解答・解説')]), el('p', [el('strong', [text('正答：3')])]), el('p', [text('解説')])]),
  ] });
  const details = out.children[0];
  assert.deepEqual(details.attributes.map((a) => a.name), ['data-answer', 'className']); // className は広告を外す目印（src/config/ad-guard.ts）
  assert.equal(details.children[1].properties.dataAnswerKey, '');
  assert.equal(details.children[2].properties.dataAnswerKey, undefined);
});

test('hast の element の details にも付き、解答以外の details には付けない', () => {
  const out = run({ type: 'root', children: [
    el('details', [el('summary', [text('解答例・解説')]), el('p', [text('正答: 2')])]),
    el('details', [el('summary', [text('サンプル')]), el('p', [text('正答：1')])]),
  ] });
  assert.equal(out.children[0].properties.dataAnswer, '');
  assert.equal(out.children[0].children[1].properties.dataAnswerKey, '');
  assert.equal(out.children[1].properties.dataAnswer, undefined);
  assert.equal(out.children[1].children[1].properties.dataAnswerKey, undefined);
});

const li = (n) => el('li', [text(`選択肢${n}の理由`)]);
const answer = (key, list = [li(1), li(2), li(3), li(4), li(5)]) => jsx('details', [
  jsx('summary', [text('解答・解説')]),
  el('p', [el('strong', [text(key)])]),
  el('p', [text('途中式')]),
  el('ol', list),
  jsx('ExamPoint', []),
]);

test('gate のページは正答の選択肢の理由だけを残し、ExamPoint を導線の目印に替える（途中式は残す）', () => {
  const out = run({ type: 'root', children: [answer('正答：3')] }, { gate: true });
  const children = out.children[0].children;
  const ol = children.find((c) => c.tagName === 'ol');
  assert.deepEqual(ol.children.map((c) => c.children[0].value), ['選択肢3の理由']);
  assert.equal(ol.properties.start, 3);
  assert.equal(children.some((c) => c.name === 'ExamPoint'), false);
  assert.equal(children.at(-1).tagName, 'answerupsell');
  assert.equal(children.some((c) => c.tagName === 'p' && c.children[0].value === '途中式'), true);
});

test('gate でも、対象外のページ・正答が番号で取れない問題・5 項目のリストが無い問題は何も消さない', () => {
  const plain = run({ type: 'root', children: [answer('正答：3')] });
  assert.equal(plain.children[0].children.find((c) => c.tagName === 'ol').children.length, 5);
  const none = run({ type: 'root', children: [answer('正答：なし（全員に得点）')] }, { gate: true });
  assert.equal(none.children[0].children.find((c) => c.tagName === 'ol').children.length, 5);
  assert.equal(none.children[0].children.some((c) => c.name === 'ExamPoint'), true);
  const four = run({ type: 'root', children: [answer('正答：2', [li(1), li(2), li(3), li(4)])] }, { gate: true });
  assert.equal(four.children[0].children.find((c) => c.tagName === 'ol').children.length, 4);
});

test('過去問の設問と選択肢だけ広告インテントを除外し、解答の開閉・絞り込みは保つ', () => {
  const choices = el('ol', [li(1), li(2)]);
  choices.properties.className = ['choices'];
  const tree = { type: 'root', children: [
    el('p', [text('導入')]), el('h2', [text('問題 No.54')]), el('p', [text('問題文')]),
    choices, jsx('ArticleInlineBanner', []), answer('正答：2'), el('p', [text('補足')]),
    el('h2', [text('復習先')]), el('ul', [li(1)]),
  ] };
  const out = run(tree, { questions: true, gate: true }).children;
  assert.deepEqual(out[2].properties.className, ['google-anno-skip']);
  assert.deepEqual(out[3].properties.className, ['choices', 'google-anno-skip']);
  for (const i of [0, 1, 4, 6, 7, 8]) assert.deepEqual(out[i], tree.children[i]);
  assert.deepEqual(out[5], run({ type: 'root', children: [tree.children[5]] }, { gate: true }).children[0]);
  assert.deepEqual(run(tree).children[2], tree.children[2]);
});

test('分野別の小見出し、表、JSX の選択肢を扱い、既存のクラスを残す', () => {
  const box = jsx('div', [el('p', [text('選択肢')])]);
  box.attributes.push({ type: 'mdxJsxAttribute', name: 'className', value: 'grid' });
  const out = run({ type: 'root', children: [
    el('h2', [text('材料')]), el('p', [text('導入')]), el('h3', [text('平成24年度 問題1')]),
    el('table', []), box, answer('正答：3'), el('h2', [text('Ⅲ-12')]), el('ul', [li(1)]),
  ] }, { questions: true }).children;
  assert.equal(out[1].properties.className, undefined);
  assert.equal(out[4].attributes[0].value, 'grid google-anno-skip');
  for (const i of [3, 7]) assert.deepEqual(out[i].properties.className, ['google-anno-skip']);
});

test('記述式の出典・解説・解答例を除外対象にせず、次の設問で再開する', () => {
  const p = (value) => el('p', [text(value)]);
  const h = (value) => el('h2', [text(value)]);
  const nodes = run({ type: 'root', children: [
    h('II-1-2 問題文'), p('出典は日本技術士会。'), p('述べよ。'), h('論点の解説'), p('解説'),
    h('設問1'), p('答えよ。'), p('IPA の解答例：例'), p('解説'), el('h3', [text('(2) 空欄 a')]), p('選べ。'),
    h('必須科目'), p('次の問題について解答せよ。'), h('事業の概要'), p('記述せよ。'), h('模範解答について'), p('解説'),
  ] }, { questions: true }).children;
  assert.deepEqual(nodes.flatMap((n, i) => n.properties.className ? [i] : []), [2, 6, 10, 12, 14]);
});
