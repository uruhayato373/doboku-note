import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderChapter } from '../scripts/build/build-standard-articles.mjs';
import {
  figureImageSrc,
  figureKey,
  figureLedgerPath,
  figureRefsOf,
  insertAnchoredFigures,
  isFigureCaption,
  loadFigureLedger,
  renderFigureImage,
  tableFiguresOf,
  validateFigureEntry,
} from '../scripts/lib/standards-figures.mjs';

const entry = {
  chapterId: '1-3',
  sourceRef: '54',
  caption: '図3-3',
  imagePage: 54,
  bbox: [474, 640, 1880, 1676],
  file: 'fig-p0054-1.webp',
  width: 1200,
  height: 883,
  review: { status: 'approved', by: 'scanned-figure-crop-auditor' },
};

const chapterWithCaption = (caption, pages = [54]) => ({
  chapterId: '1-3',
  bookNumber: 1,
  chapterNumber: 3,
  nodes: [{ type: 'caption', lines: [{ text: caption }], pages }],
});

test('生成器はキャプションと SourceRef の間に、台帳の図を <ArticleImage>（alt はキャプション）で差し込む', () => {
  const figureOf = (chapterId, sourceRef, caption) =>
    figureKey(chapterId, sourceRef, caption) === figureKey(entry.chapterId, entry.sourceRef, entry.caption)
      ? renderFigureImage('chubu/special', entry)
      : null;
  const markdown = renderChapter(chapterWithCaption('図3-3'), [], new Map(), [], null, null, figureOf);
  const blocks = markdown.split('\n').filter((line) => line.trim() && !line.startsWith('{/*') && !line.startsWith('    '));
  assert.deepEqual(blocks, [
    '**図3-3**',
    '<ArticleImage src="/posts/standards-articles/chubu/special/img/fig-p0054-1.webp" alt="図3-3" width="1200" height="883" size="medium" />',
    '<SourceRef pages="54" kind="figure" />',
  ]);
  const [ref] = figureRefsOf(markdown);
  assert.deepEqual(ref.file, 'fig-p0054-1.webp');
  assert.equal(ref.caption, '図3-3');
  assert.equal(ref.sourceRef, '54');
});

test('台帳に無い図は今までどおりキャプションと SourceRef だけで、検査は「画像が無い」と数える', () => {
  const markdown = renderChapter(chapterWithCaption('図9-9 別の図'), [], new Map(), [], null, null, () => null);
  assert.ok(!markdown.includes('<ArticleImage'));
  const [ref] = figureRefsOf(markdown);
  assert.equal(ref.file, null);
  assert.equal(ref.caption, '図9-9 別の図');
});

test('キャプションの照合は空白（全角を含む）の違いを無視し、ページ・章が違えば別の図', () => {
  assert.equal(figureKey('40-1', '777', '表6－1　地山条件'), figureKey('40-1', '777', '表6－1地山条件'));
  assert.notEqual(figureKey('1-3', '54', '図3-3'), figureKey('1-3', '55', '図3-3'));
  assert.notEqual(figureKey('1-3', '54', '図3-3'), figureKey('1-2', '54', '図3-3'));
});

test('台帳の 1 件の形: 承認されていない・bbox が逆・webp でない は拾う', () => {
  assert.deepEqual(validateFigureEntry(entry), []);
  assert.match(validateFigureEntry({ ...entry, review: { status: 'draft' } }).join(), /承認されていない/);
  assert.match(validateFigureEntry({ ...entry, bbox: [10, 10, 5, 20] }).join(), /bbox/);
  assert.match(validateFigureEntry({ ...entry, file: 'fig.png' }).join(), /webp/);
});

test('キャプションの記号は alt で逃がし、src は R2 のキーと同じ /posts/standards-articles/ の形', () => {
  assert.equal(figureImageSrc('kinki/common', 'a.webp'), '/posts/standards-articles/kinki/common/img/a.webp');
  assert.match(renderFigureImage('kinki/common', { ...entry, caption: '図 "A"' }), /alt="図 &quot;A&quot;"/);
});

test('実データ: 中部の特記仕様書 1-3 の図3-3（p.54）が台帳にあり、章記事に画像が入っている', () => {
  const ledger = loadFigureLedger('chubu/special');
  assert.ok(ledger, figureLedgerPath('chubu/special'));
  const figure = ledger.figures.find((f) => f.chapterId === '1-3' && f.caption === '図3-3');
  assert.equal(figure?.sourceRef, '54');
  const chapter = readFileSync(new URL('../content/site/standards-articles/chubu/special/chapters/1-3.md', import.meta.url), 'utf8');
  const ref = figureRefsOf(chapter).find((r) => r.caption === '図3-3');
  assert.equal(ref?.file, figure.file);
});

// ---- DN-0881: 表の領域・組み直した表の中に出た図のキャプション ----

test('図のキャプションの判定: 図の番号を持つものだけ（図 一 覧・図書名は図ではない）', () => {
  for (const text of ['図3-1', '図 19 連続した線データの作成例', '図−1 砂置換と散乱型の相関', '図５−２ 内空変位の測線', '図-4 計器の構成例']) {
    assert.ok(isFigureCaption(text), text);
  }
  for (const text of ['図 一 覧', '図書名', '表3-1', '凡例']) assert.ok(!isFigureCaption(text), text);
});

const tableNode = (lines, pages = [53, 54]) => ({ type: 'table', lines: lines.map((text) => ({ text })), pages });

test('表の領域に吸われた図のキャプションの後ろに、表の SourceRef のページで台帳の図を差し込む（表のキャプションには差し込まない）', () => {
  const asked = [];
  const figureOf = (chapterId, sourceRef, caption) => {
    asked.push([chapterId, sourceRef, caption]);
    return caption === '図3-1' ? '<ArticleImage src="/posts/standards-articles/chubu/special/img/fig-p0053-1.webp" alt="図3-1" width="1200" height="579" size="medium" />' : null;
  };
  const chapter = { chapterId: '1-3', bookNumber: 1, chapterNumber: 3, nodes: [tableNode(['図3-1', '', 'A  B', '1  2'])] };
  const markdown = renderChapter(chapter, [], new Map(), [], null, null, figureOf);
  assert.deepEqual(asked, [['1-3', '53-54', '図3-1']]);
  const lines = markdown.split('\n').filter((l) => l.trim());
  const at = lines.indexOf('**図3-1**');
  assert.match(lines[at + 1], /^<ArticleImage src="[^"]*fig-p0053-1\.webp"/);
  const [ref] = figureRefsOf(markdown);
  assert.deepEqual({ ...ref, line: undefined }, { line: undefined, sourceRef: '53-54', file: 'fig-p0053-1.webp', caption: '図3-1', inTable: true });

  const tableOnly = renderChapter({ ...chapter, nodes: [tableNode(['表3-1 寸法', '', 'A  B', '1  2'])] }, [], new Map(), [], null, null, figureOf);
  assert.equal(asked.length, 1, '表のキャプションでは台帳を引かない');
  assert.ok(!tableOnly.includes('<ArticleImage'));
});

test('検査用の数え方: 表の領域の図のキャプションで画像が無いものは file=null・コードブロックの中と図の SourceRef の直前は二重に数えない', () => {
  const markdown = [
    '**図 3 橋梁上部構造の測定位置（例）**',
    '',
    '```text',
    '**図 9 版面の中の文字**',
    '```',
    '',
    '<SourceRef pages="165-167" kind="table" />',
    '',
    '**図 一 覧**',
    '',
    '**図3-3**',
    '',
    '<ArticleImage src="/posts/standards-articles/chubu/special/img/fig-p0054-1.webp" alt="図3-3" width="1200" height="883" size="medium" />',
    '',
    '<SourceRef pages="54" kind="figure" />',
  ].join('\n');
  const refs = figureRefsOf(markdown);
  assert.deepEqual(refs.map((r) => [r.caption, r.sourceRef, r.file, Boolean(r.inTable)]), [
    ['図 3 橋梁上部構造の測定位置（例）', '165-167', null, true],
    ['図3-3', '54', 'fig-p0054-1.webp', false],
  ]);
});

test('実データ: 中部の特記 1-3 の図3-1・図3-2（表の領域・p.53-54）と近畿の必携 29-4 の図−1 に画像が入っている（DN-0881）', () => {
  for (const [doc, chapterId, caption] of [
    ['chubu/special', '1-3', '図3-1'],
    ['chubu/special', '1-3', '図3-2'],
    ['kinki/hikkei', '29-4', '図−1 砂置換と散乱型の相関（乾燥密度・全データ）'],
  ]) {
    const figure = loadFigureLedger(doc).figures.find((f) => f.chapterId === chapterId && f.caption === caption);
    assert.ok(figure, `${doc} ${caption}`);
    const chapter = readFileSync(new URL(`../content/site/standards-articles/${doc}/chapters/${chapterId}.md`, import.meta.url), 'utf8');
    const ref = figureRefsOf(chapter).find((r) => r.caption === caption);
    assert.equal(ref?.inTable, true);
    assert.equal(ref?.file, figure.file);
    assert.equal(ref?.sourceRef, figure.sourceRef);
  }
});

test('表の測定箇所の図は、章・ページ・工種の番号が合う所だけに、題と幅の上限つきで返る（DN-1521）', () => {
  const cell = { ...entry, chapterId: '3-7', sourceRef: '139', caption: '測定箇所の図 鋼製伸縮継手製作工（部材長）', label: '部材長', tableGroup: 1, displayWidth: 380 };
  const ledger = { figures: [entry, cell, { ...cell, tableGroup: 2, review: { status: 'draft' } }] };
  const figures = tableFiguresOf('mlit/sekou-kanri-kijun', '3-7', ledger);
  assert.equal(figures('139', 1).length, 1);
  assert.match(figures('139', 1)[0], /caption="部材長" .*maxDisplayWidth="380"/);
  assert.deepEqual([figures('139', 0), figures('139', 2), figures('140', 1)], [[], [], []]);
  assert.equal(figures('139').length, 1, '番号を省くとその表の承認済みの図の全部');
  assert.deepEqual(validateFigureEntry(cell), []);
  assert.match(validateFigureEntry({ ...cell, tableGroup: -1 }).join(), /tableGroup/);
});

test('施工管理基準の「図に示す各点」の図が、覆工コンクリート工と吹付工の節にある', () => {
  const read = (id) => JSON.parse(readFileSync(`content/site/standards-articles/mlit/sekou-kanri-kijun/chapters/${id}.grouped.json`, 'utf8')).markdown; // root-ok: テストはルートで走る
  const section = (id, title) => read(id).split(/\n(?=#{2,4} )/).find((s) => s.includes(title) && s.startsWith('###'));
  assert.match(section('8-4', '覆工コンクリート工'), /sokutei-p203-1\.webp/);
  assert.match(section('8-3', '吹付工'), /sokutei-p201-3\.webp/);
});

test('キャプションの無い図は、台帳の anchor の行の前後に入り、行が無ければ止まる（DN-1543）', () => {
  const fig = (file, anchor, extra = {}) => ({ ...entry, file, anchor, ...extra });
  const insert = (...figures) => insertAnchoredFigures('手順A\n\n手順B\n\n手順A', 'tohoku/reference', '1-3', { figures });
  const order = (md) => md.split('\n').filter(Boolean).map((l) => l.match(/img\/([^"]+)/)?.[1] ?? l);
  assert.deepEqual(
    order(insert(fig('a.webp', { after: '手順A' }), fig('b.webp', { after: '手順A' }), fig('c.webp', { before: '手順A', nth: 2 }))),
    ['手順A', 'a.webp', 'b.webp', '手順B', 'c.webp', '手順A'],
  );
  assert.equal(insert(fig('a.webp', { after: '手順A' }, { review: { status: 'draft' } })), '手順A\n\n手順B\n\n手順A');
  assert.throws(() => insert(fig('a.webp', { after: '手順C' })), /置き場所/);
  assert.deepEqual(validateFigureEntry(fig('a.webp', { after: '手順A' })), []);
  assert.match(validateFigureEntry(fig('a.webp', { after: 'x', before: 'y' })).join(), /anchor/);
});

test('東北 16-1 の様式図・記号・手順図が、それぞれの場所にある（DN-1543）', () => {
  const md = readFileSync('content/site/standards-articles/tohoku/reference/chapters/16-1.md', 'utf8'); // root-ok: テストはルートで走る
  const at = (s) => { const i = md.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at('fig-p0357-1.webp') < at('（設 置）第４'));
  // 図の置き場所（anchor）の印刷ページ番号の行は本文に出ない（DN-1564）ので、前後の表との順で見る
  assert.ok(at('| 記号 | ③ |') < at('fig-p0361-1.webp') && at('fig-p0361-1.webp') < at('| 記号 | ⑤ |'));
  assert.doesNotMatch(md, /^\\?-\d{3}-$/m);
  assert.ok(at('(4)両車線通行止めの解除') < at('fig-p0392-1.webp') && at('fig-p0392-1.webp') < at('fig-p0392-2.webp'));
  assert.equal(md.match(/<ArticleImage /g).length, 38);
});
