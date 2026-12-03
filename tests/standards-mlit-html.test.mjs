import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { expandTable, parseSectionPage, renderSectionMarkdown, tableToGfm } from '../scripts/lib/standards-mlit-html.mjs';
import { fromHtml } from 'hast-util-from-html';

// 国交省「土木工事共通仕様書（案）」の HTML 版を章記事にする読み取り（2026-12-03・正本の取り込み）。

const PAGE = `<html><body><main>
<h3 id="setsu3-2-6" data-doc-level="setsu" data-doc-number="3-2-6" data-doc-title="第6節\u3000一般舗装工">第6節\u3000一般舗装工</h3>
<h4 id="jyo-3-2-6-1" data-doc-level="jyo" data-doc-number="3-2-6-1">3-2-6-1\u3000一般事項</h4>
<h5 id="kou-3-2-6-1-1" data-doc-level="kou" data-doc-number="3-2-6-1-1">1.適用工種</h5>
<p>受注者は、<a class="glossary-term" href="x.html#kou-1"><strong>指示</strong></a>に従う。{a}</p>
<p class="doc-list doc-list-kakko"><span class="doc-list-marker">（1）</span><span class="doc-list-body">混合物</span></p>
<figure class="tbl" data-figure-id="h3-2-16"><figcaption class="fig-caption">表3-2-16\u3000下層路盤の品質規格</figcaption>
<table class="fig-table"><tbody>
<tr><th scope="col">工法</th><th scope="col">試験項目</th><th scope="col">規格値</th></tr>
<tr><th rowspan="2" scope="rowgroup">粒状路盤</th><th scope="row">PI</th><td>6以下</td></tr>
<tr><th scope="row">修正CBR(%)</th><td><p>20以上</p><p>[30以上]</p></td></tr>
</tbody></table>
<p class="fig-note doc-list doc-list-note"><span class="doc-list-marker">［注1］</span><span class="doc-list-body">注の本文</span></p>
</figure>
<figure class="fig" data-figure-id="z1-1-1"><div class="fig-image"><img src="./img/z1-1-1.png" alt="z1-1-1"/></div><figcaption class="fig-caption">図1-1-1\u3000名札の標準図</figcaption></figure>
<script type="application/ld+json">{"name":"捨てる"}</script>
<figure class="inyou"><p><span>（1）<a href="https://laws.e-gov.go.jp/law/322AC0000000035">会計法<svg><path d=""/></svg></a></span><span>（令和元年5月改正）</span></p></figure>
</main></body></html>`;

test('節ページを条・項・本文・表・図・引用に分ける', () => {
  const parsed = parseSectionPage(PAGE);
  assert.deepEqual(parsed.section, { number: '3-2-6', headingText: '第6節 一般舗装工' });
  assert.deepEqual(parsed.blocks.map((b) => b.type), ['jyo', 'kou', 'p', 'p', 'table', 'figure', 'inyou']);
  assert.equal(parsed.blocks[3].text, '（1）混合物');
  assert.deepEqual(parsed.blocks[4].notes, ['［注1］注の本文']);
});

test('章記事と同じ書式の Markdown にする（MDX の波括弧・リンク記法を逃がす）', () => {
  const md = renderSectionMarkdown(parseSectionPage(PAGE), { imageSrc: () => ({ src: '/posts/x/z1-1-1.webp', width: 10, height: 20 }) });
  assert.match(md, /^## 第6節 一般舗装工$/m);
  assert.match(md, /^### 3-2-6-1 一般事項$/m);
  assert.match(md, /^#### 1\. 適用工種$/m);
  assert.match(md, /受注者は、指示に従う。\\\{a\\\}/);
  assert.match(md, /^\*\*表3-2-16 {4}下層路盤の品質規格\*\*$/m);
  assert.match(md, /^\| 粒状路盤 \| 修正CBR\(%\) \| 20以上 \\\[30以上\\\] \|$/m);
  assert.match(md, /<ArticleImage src="\/posts\/x\/z1-1-1.webp" alt="図1-1-1 名札の標準図" width="10" height="20" size="medium" \/>/);
  assert.match(md, /\[会計法\]\(https:\/\/laws\.e-gov\.go\.jp\/law\/322AC0000000035\)/);
  assert.doesNotMatch(md, /捨てる/);
});

test('結合セルは覆うマスへ値を繰り返し、2 段の見出しは列ごとにつなぐ', () => {
  const table = fromHtml('<table><tr><th colspan="2">名\u3000称</th><th rowspan="2">説明</th></tr><tr><th>Ａ</th><th>Ｂ</th></tr><tr><th>土</th><td>砂</td><td>山盛り</td></tr></table>', { fragment: true }).children[0];
  const expanded = expandTable(table);
  assert.equal(expanded.headerRowCount, 2);
  assert.equal(tableToGfm(expanded).split('\n')[0], '| 名 称 Ａ | 名 称 Ｂ | 説明 |');
});

test('取り込んだ国交省版: 条 1,804 件が近畿版と同じ番号の並びで、すべての章に本文がある', () => {
  const read = (doc) => JSON.parse(readFileSync(join(REPO_ROOT, 'content/site/standards-articles', doc, 'manifest.json'), 'utf8'));
  const numbers = (manifest) => manifest.chapters.flatMap((c) => c.sections.flatMap((s) => s.articles.map((a) => a.number)));
  const mlit = read('mlit/common');
  assert.equal(numbers(mlit).length, 1804);
  assert.deepEqual(numbers(mlit), numbers(read('kinki/common')));
  for (const chapter of mlit.chapters) assert.ok(chapter.outputBytes > 1000, `${chapter.chapterId} の本文が空に近い`);
});
