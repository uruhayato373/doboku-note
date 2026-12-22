import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { diffEditions, referenceImpact, standardReferences } from '../scripts/lib/standards-revision-impact.mjs';
import { run } from '../scripts/reports/report-standards-revision-impact.mjs';

// 基準の改定で読み直す記事を拾う道具の契約（架空の版）。取得失敗・比較 0 を「変更なし」にしない。

const LONG = '受注者は、コンクリートの打込みにあたり、あらかじめ打込み順序と一層の高さを定め、監督職員の承諾を得てから施工しなければならない。';
const chapter = (...articles) => articles.map(([number, title, body]) => `### ${number} ${title}\n\n#### 1. 一般事項\n\n${body}\n`).join('\n');
const OLD = chapter(['1-3-6-1', '適用', '本節は打込みに適用する。'], ['1-3-6-4', '打設', LONG], ['1-3-6-5', '締固め', '厚さは10cmとする。']);
const diff = (next, before = OLD) => diffEditions(new Map([['1-3', before]]), new Map([['1-3', next]]));
const state = (result, number) => result.articles.get(number)?.state;
const impact = (result, line) => standardReferences(line, 'mlit/common').map((reference) => referenceImpact(reference, result))[0];

test('変更なし: 空白・全角半角の揺れは変更にせず、影響も出さない', () => {
  const result = diff(OLD.replace('10cm', '１０ｃｍ').replace('本節は', '本節は '));
  assert.deepEqual([...result.articles.values()].map((entry) => entry.state), ['same', 'same', 'same']);
  assert.equal(result.compared, 3);
  assert.equal(impact(result, '[打設](/standards/mlit/common/1-3#1-3-6-4)'), null);
  assert.equal(impact(result, '[第3章](/standards/mlit/common/1-3)'), null);
});

test('内容変更: 数値だけの変更も拾い、その条の参照だけを理由つきで出す', () => {
  const result = diff(OLD.replace('10cm', '15cm'));
  assert.equal(state(result, '1-3-6-5'), 'changed');
  assert.match(impact(result, '[1-3-6-5](/standards/mlit/common/1-3)').reasons[0], /1-3-6-5: 条の本文か題名が変わった/u);
  assert.equal(impact(result, '[1-3-6-4](/standards/mlit/common/1-3)'), null);
  assert.deepEqual(impact(result, '[第3章](/standards/mlit/common/1-3)').kind, 'scope');
});

test('条番号変更: 移動先の候補を示し、前の番号に別の条が入っても取り違えない', () => {
  const moved = chapter(['1-3-6-1', '適用', '本節は打込みに適用する。'], ['1-3-6-4', '準備', '新しい条の本文。'], ['1-3-6-5', '打設', LONG], ['1-3-6-6', '締固め', '厚さは10cmとする。']);
  const result = diff(moved);
  assert.deepEqual(result.articles.get('1-3-6-4'), { state: 'moved', to: '1-3-6-5', title: '1-3-6-4 打設' });
  assert.match(impact(result, '[打設](/standards/mlit/common/1-3#1-3-6-4)').reasons[0], /1-3-6-5 へ移った可能性/u);
  // 短い条は本文の一致だけで移動とみなさない
  assert.equal(state(result, '1-3-6-5'), 'changed');
});

test('削除と追加を分ける', () => {
  const result = diff(chapter(['1-3-6-1', '適用', '本節は打込みに適用する。'], ['1-3-6-5', '締固め', '厚さは10cmとする。'], ['1-3-6-9', '養生', '新設の条。']));
  assert.equal(state(result, '1-3-6-4'), 'removed');
  assert.equal(state(result, '1-3-6-9'), 'added');
});

test('取得失敗: 読めない章は比較から外して残し、参照も「比べていない」と返す', () => {
  const result = diff(null);
  assert.deepEqual([result.compared, result.failedChapters], [0, ['1-3']]);
  assert.equal(impact(result, '[打設](/standards/mlit/common/1-3#1-3-6-4)').kind, 'unread');
});

test('過去問の設問番号と行番号を付け、ほかの文書への参照は拾わない', () => {
  const mdx = '## 問題 No.32\n\n2. [条](/standards/mlit/common/3-2-6#3-2-6-12)\n[別](/standards/kinki/hikkei/1-3)\n\n## まとめ\n[章](https://doboku-note.com/standards/mlit/common/9-1)';
  assert.deepEqual(standardReferences(mdx, 'mlit/common').map(({ line, question, articles, scope }) => ({ line, question, articles, scope })), [
    { line: 3, question: 32, articles: ['3-2-6-12'], scope: '3-2-6' },
    { line: 7, question: null, articles: [], scope: '9-1' },
  ]);
});

test('CLI: 存在しない版・空のフォルダは exit 1 で「検査不成立」と言う', () => {
  const empty = mkdtempSync(join(tmpdir(), 'standards-old-'));
  try {
    assert.equal(run({ argv: [], quiet: true }).code, 1);
    for (const old of ['no-such-ref', empty]) {
      const result = run({ argv: ['--old', old], quiet: true });
      assert.equal(result.code, 1);
      assert.match(result.stderr, /検査不成立/u);
    }
    writeFileSync(join(empty, '1-3.md'), '');
    assert.match(run({ argv: ['--old', empty], quiet: true }).stderr, /読めない章/u);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});

test('CLI: 同じ版どうしは全条を比べて変更 0（検査数を出す）', () => {
  const result = run({ argv: ['--old', 'content/site/standards-articles/mlit/common/chapters', '--json'], quiet: true });
  const report = JSON.parse(result.stdout);
  assert.equal(result.code, 0);
  assert.ok(report.compared > 1000 && report.references > 50, `条 ${report.compared}・参照 ${report.references}`);
  assert.deepEqual([report.changes, report.impacts], [[], []]);
});
