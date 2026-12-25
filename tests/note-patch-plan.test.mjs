import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPatchOps, diffHunks, publishedLines } from '../scripts/lib/note-patch-plan.mjs';
import { classifyPatchRun } from '../scripts/lib/note-patch-route.mjs';
import { alreadyApplied, boundarySideProblems, planProblems, sequenceProblems, verifyProblems } from '../scripts/lib/note-editor-patch.mjs';

const doc = (...lines) => `---\ntitle: "x"\n---\n\n# 題名\n\n${lines.join('\n\n')}\n`;
const base = ['導入の文です。', '- 一つ目の項目', '---', '## 想定問答', '**解決策1**: 令和4年の改正で設置が可能となったことを踏まえる。', 'https://note.com/a/n/n1'];
const build = (next, opts) => buildPatchOps(doc(...base), doc(...next), opts);

test('コメント・H1・frontmatter だけの差は公開本文の差にしない', () => {
  assert.deepEqual(publishedLines('---\na: 1\n---\n\n# 題\n\n<!-- cta -->\n本文\n'), ['本文']);
  assert.match(buildPatchOps(doc('本文'), doc('<!-- x -->\n本文')).reason, /差が無い/);
});

test('太字の外の書き換えは、本文に 1 か所だけの短い範囲の置き換えになる', () => {
  const next = base.with(4, '**解決策1**: 令和7年の改正で設置が可能となったことを踏まえる。');
  const { ops } = build(next);
  assert.equal(ops.length, 1);
  assert.equal(ops[0].op, 'replace');
  assert.ok(!ops[0].from.includes('*'));
  assert.equal(next[4].includes(ops[0].to), true);
});

test('同じ語が複数あるときは、1 か所に絞れるまで範囲を広げる', () => {
  const old = doc('品質管理は3回測る。', '安全管理は3回測る。');
  const { ops } = buildPatchOps(old, doc('品質管理は3回測る。', '安全管理は5回測る。'));
  assert.ok(ops[0].from.includes('全'));
});

test('段落のまとまりは直前の文を目印にした差し込みになり、有料境界のどちら側かを持つ', () => {
  const next = base.toSpliced(2, 0, '## 無料の見本', '質問です。', '- 直す前');
  const { ops } = build(next, { paidBoundary: '想定問答' });
  assert.deepEqual(ops[0].blocks.map((b) => b.tag), ['H2', 'P', 'LI']);
  assert.equal(ops[0].after, '一つ目の項目');
  assert.equal(ops[0].side, 'free');
});

test('部分更新で表せない差分は理由を返す（全文の貼り直しに回す）', () => {
  const reason = (next, opts) => build(next, opts).reason;
  assert.match(reason(base.toSpliced(0, 1)), /削除/);
  assert.match(reason(base.with(4, '解決策1: 令和4年の改正で設置が可能となったことを踏まえる。')), /太字/);
  assert.match(reason(base.with(5, 'https://note.com/a/n/n2')), /URL/);
  assert.match(reason(base.toSpliced(3, 0, '区切り線の直後の文')), /直前が文ではない/);
  assert.match(reason(base.toSpliced(1, 0, '![図](img/a.png)')), /画像/);
  assert.match(reason(base.with(1, '1. 一つ目の項目')), /種類/);
  const linked = (u) => doc(`[記事](https://example.com/${u})を読む。`);
  assert.match(buildPatchOps(linked('a'), linked('b')).reason, /リンク/);
  assert.match(build(base.with(0, '導入。'), { paidBoundary: '別の見出し' }).reason, /境界/);
});

test('行の差分は離れた変更を別々の塊に分ける', () => {
  assert.deepEqual(diffHunks(['a', 'b', 'c', 'd'], ['a', 'x', 'c', 'y', 'd']), [{ at: 1, del: ['b'], add: ['x'] }, { at: 3, del: [], add: ['y'] }]);
});

const P = (text) => ({ tag: 'P', text }); const LI = (text) => ({ tag: 'LI', text });
const insert = { op: 'insert-blocks', after: '項目', blocks: [P('足す文')], markdown: '足す文', side: 'free' };
test('差し込みの後は、ほかのブロックが 1 つも変わっていないことまで確かめる', () => {
  const before = [P('前'), LI('項目'), P('後')];
  assert.deepEqual(planProblems([insert], before), []);
  const good = [P('前'), LI('項目'), P('足す文'), P('後')];
  assert.deepEqual([...verifyProblems([insert], good), ...sequenceProblems([insert], before, good)], []);
  assert.equal(alreadyApplied([insert], good), true);
  assert.match(planProblems([insert], good).join(), /すでに/);
  assert.match(sequenceProblems([insert], before, [P('前'), LI('項目'), LI('足す文'), P('後')]).join(), /3 番目/);
  assert.match(sequenceProblems([insert], before, [...good.slice(0, 3), P('後ろ')]).join(), /4 番目/);
  assert.match(sequenceProblems([insert], before, [...good, P('')]).join(), /空の段落/);
  assert.match(sequenceProblems([insert], before, good.slice(0, 3)).join(), /無し/);
});

test('足した文が有料側に落ちたら外れる・境界を読めないときも合格にしない', () => {
  const html = '<p name="a">足す文</p><h2 name="sep">有料</h2>';
  assert.deepEqual(boundarySideProblems([insert], html, 'sep'), []);
  assert.match(boundarySideProblems([insert], '<h2 name="sep">有料</h2><p>足す文</p>', 'sep').join(), /無料側に無い/);
  assert.match(boundarySideProblems([insert], html, null).join(), /読めない/);
});

test('部分更新の結果: 記録まで済んだ本文だけの記事を反映済みにし、保存前の失敗は全文へ、保存後の外れは失敗にする', () => {
  const items = ['a', 'b', 'c', 'd', 'e'].map((path) => ({ path, parts: path === 'b' ? ['body', 'tags'] : ['body'], needsPdfPull: true }));
  const r = classifyPatchRun(items, {
    ok: [{ article: 'a', recorded: true }, { article: 'b', recorded: true }], already: [],
    skipped: [{ article: 'c' }], failed: [], failedAfterSave: [{ article: 'd', reason: 'x' }],
  });
  assert.deepEqual(r.updated, [{ path: 'a', parts: ['body'], via: 'patch' }]);
  assert.deepEqual(r.failed.map((x) => x.path), ['d']);
  assert.deepEqual(r.rest.map((x) => [x.path, x.needsPdfPull]), [['b', false], ['c', true], ['e', true]]);
  assert.equal(classifyPatchRun(items, null).rest.length, 5);
});
