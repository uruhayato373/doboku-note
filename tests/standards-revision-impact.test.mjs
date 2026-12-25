import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { diffEditions, referenceImpact, standardReferences } from '../scripts/lib/standards-revision-impact.mjs';
import { figuresNear, manuscriptImpact, productsContaining } from '../scripts/lib/standards-revision-materials.mjs';
import { run } from '../scripts/reports/report-standards-revision-impact.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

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

test('CLI: 条が増えただけの改定でも、その章へリンクする原稿を照合する', () => {
  const chapters = join(REPO_ROOT, 'content/site/standards-articles/mlit/common/chapters');
  const old = mkdtempSync(join(tmpdir(), 'standards-added-'));
  try {
    cpSync(chapters, old, { recursive: true });
    const file = join(old, '1-1.md');
    const text = readFileSync(file, 'utf8');
    const next = text.replace(/^### 1-1-1-2 [\s\S]*?(?=^### )/mu, '');
    assert.notEqual(next, text);
    writeFileSync(file, next);
    const report = JSON.parse(run({ argv: ['--old', old, '--json'], quiet: true }).stdout);
    assert.deepEqual(report.changes.map((c) => [c.number, c.state]), [['1-1-1-2', 'added']]);
    assert.ok(report.materials.checkedManuscripts > 0);
  } finally {
    rmSync(old, { recursive: true, force: true });
  }
});

test('CLI: 同じ版どうしは全条を比べて変更 0（検査数を出す）', () => {
  const result = run({ argv: ['--old', 'content/site/standards-articles/mlit/common/chapters', '--json'], quiet: true });
  const report = JSON.parse(result.stdout);
  assert.equal(result.code, 0);
  assert.ok(report.compared > 1000 && report.references > 50, `条 ${report.compared}・参照 ${report.references}`);
  assert.deepEqual([report.changes, report.impacts], [[], []]);
});

test('分割: 旧条の文が 2 つの条に分かれたら両方を示し、片方に全部残るなら分割と呼ばない', () => {
  const A = '受注者は、打込みに先立ち型枠と鉄筋の状態を点検し、異物を取り除かなければならない。';
  const B = '受注者は、打ち終わったコンクリートを所定の期間、湿潤な状態に保たなければならない。';
  const old = chapter(['1-3-6-4', '打設と養生', A + B]);
  const split = diff(chapter(['1-3-6-4', '打設', A], ['1-3-6-5', '養生', B]), old);
  assert.deepEqual(split.articles.get('1-3-6-4'), { state: 'split', to: ['1-3-6-4', '1-3-6-5'], title: '1-3-6-4 打設と養生' });
  assert.equal(split.articles.has('1-3-6-5'), false);
  assert.match(impact(split, '[条](/standards/mlit/common/1-3#1-3-6-4)').reasons[0], /1-3-6-4・1-3-6-5 に分かれた可能性/u);
  assert.equal(state(diff(chapter(['1-3-6-4', '打設と養生', A + B + '記録を残す。'], ['1-3-6-5', '別', A]), old), '1-3-6-4'), 'changed');
});

test('分割: 旧版からほかの条にもある定型文は、分割先に数えない', () => {
  const common = '受注者は、これにより難い場合は、設計図書に関して監督職員と協議しなければならない。';
  const own = '受注者は、打込みの高さと順序を定めた計画書を、施工の前に作成しなければならない。';
  const old = chapter(['1-3-6-4', '打設', own + common], ['1-3-6-5', '養生', common]);
  assert.equal(state(diff(chapter(['1-3-6-4', '打設', own + '記録を残す。'], ['1-3-6-5', '養生', common]), old), '1-3-6-4'), 'changed');
});

test('未同定: 同じ本文の条が複数あるときは、移動先を 1 本に決めない', () => {
  const result = diff(chapter(['1-3-7-1', '打設', LONG], ['1-3-8-1', '打設', LONG]), chapter(['1-3-6-4', '打設', LONG]));
  assert.equal(state(result, '1-3-6-4'), 'unidentified');
  assert.match(impact(result, '[条](/standards/mlit/common/1-3#1-3-6-4)').reasons[0], /未同定/u);
});

test('逆引き: 同じ節の図、条番号かリンクで結ばれた原稿、まとめ商品までをたどる', () => {
  assert.deepEqual(figuresNear('## 問題 No.1\n![a](/x/a.svg)\n## 問題 No.2\n根拠\n![b](/x/b.svg)\n## 問題 No.3\n![c](/x/c.svg)', 4), ['/x/b.svg']);
  const affected = { articles: new Set(['1-3-6-4']), pages: new Set(['/standards/mlit/common/1-3']) };
  assert.equal(manuscriptImpact('共通仕様書 1-3-6-4 による。', affected).length, 1);
  assert.equal(manuscriptImpact('電話 1-3-6-4 へ。\n仕様書 1-3-6-45 と 21-3-6-4', affected).length, 0);
  assert.equal(manuscriptImpact('[条](https://doboku-note.com/standards/mlit/common/1-3#x)', affected).length, 1);
  assert.equal(manuscriptImpact('/standards/mlit/common/1-3-6 と /standards/mlit/common/1-30', affected).length, 0);
  const products = [{ id: 'single', members: ['a.md'] }, { id: 'pack', includes: ['single'] }, { id: 'all', includes: ['pack'] }, { id: 'other', members: ['b.md'] }];
  assert.deepEqual(productsContaining(new Set(['a.md']), products).map((p) => p.id), ['single', 'pack', 'all']);
});
