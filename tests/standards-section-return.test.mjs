import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 長い共通仕様書の章で、節の終わりから「資料内を移動」へ戻れること（静的検査）。
const nav = readFileSync(new URL('../src/components/standards/StandardsNavigation.tsx', import.meta.url), 'utf8');
const page = readFileSync(new URL('../src/components/standards/pages/StandardChapterPage.tsx', import.meta.url), 'utf8');

test('節ごと（H2 の前と本文の末尾）に戻りリンクを置く', () => {
  assert.match(page, /h2:\s*\(props[^)]*\)\s*=>[\s\S]{0,120}<StandardsNavReturnLink \/>/);
  assert.match(page, /longChapter && <StandardsNavReturnLink \/>/);
  assert.match(nav, /資料内を移動へ戻る/);
});

test('戻り先の id は 1 か所ずつだけ定義され、リンクと一致する', () => {
  for (const name of ['STANDARDS_NAV_MOBILE_ID', 'STANDARDS_NAV_PC_ID']) {
    const ids = [...nav.matchAll(new RegExp(`id=\\{${name}\\}`, 'g'))];
    // PC は「木の目次」と「通常の枠」の排他の 2 経路。どちらか 1 つしか描かれない
    assert.ok(ids.length >= 1 && ids.length <= 2, `${name} の定義数 ${ids.length}`);
    assert.match(nav, new RegExp(`href=\\{\`#\\$\\{${name}\\}\`\\}`));
  }
  assert.equal([...nav.matchAll(/id=\{STANDARDS_NAV_MOBILE_ID\}/g)].length, 1);
  // PC の 2 経路は排他: 通常の枠は !treeMode のときだけ、木の目次は usesTreeNav の文書だけ。どちらも MetaCard の id に付け、
  // 包みの要素を足さない（右の欄の並びと計測の印 data-cta-label は MetaCard の直下で読まれる・rail-continuation.test）
  assert.match(nav, /node: !treeMode &&\s*\(\s*<MetaCard id=\{STANDARDS_NAV_PC_ID\}/);
  // 木の目次はモバイルの開閉にも同じ部品で出るので、id は右の欄の並びでだけ cloneElement で付ける（同じ id を 2 か所に出さない）
  assert.match(nav, /item\.kind === 'tree'[^\n]*cloneElement\(item\.node, \{ id: STANDARDS_NAV_PC_ID \}\)/);
  assert.doesNotMatch(nav, /<DocumentTreeNav id=/);
  assert.doesNotMatch(nav, /<div id=\{STANDARDS_NAV_PC_ID\}/);
  assert.notEqual(nav.match(/const STANDARDS_NAV_MOBILE_ID = '([^']+)'/)[1], nav.match(/const STANDARDS_NAV_PC_ID = '([^']+)'/)[1]);
});

test('見えている幅の側だけがリンクとして出る（モバイル用は PC で、PC 用はモバイルで非表示）', () => {
  assert.match(nav, /MOBILE_ID\}`\}[^>]*inline-flex zenn-desktop:hidden/);
  assert.match(nav, /PC_ID\}`\}[^>]*hidden zenn-desktop:inline-flex/);
});

test('リンクは 24px 以上のヒット領域で、固定配置を足していない', () => {
  assert.match(nav, /RETURN_LINK_CLASS = '[^']*min-h-6[^']*items-center/);
  assert.doesNotMatch(nav, /\bfixed\b|\bsticky\b.*return|position:\s*fixed/i);
  assert.doesNotMatch(page, /\bfixed\b|position:\s*fixed/);
});
