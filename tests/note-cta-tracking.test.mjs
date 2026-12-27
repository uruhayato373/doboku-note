import { test } from 'node:test';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('単品の精読ガイド5枚も分類画像を使い、個別のURL・商品名・計測を保ち、改定の多い価格を表示しない', () => {
  const rows = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', `
    import React from 'react';
    import {renderToStaticMarkup} from 'react-dom/server';
    import {readFileSync} from 'node:fs';
    import NoteLink from './src/components/ui/NoteLink/NoteLink.tsx';
    globalThis.React=React;
    const names=['economic-management','human-resource-management','information-management','safety-management','social-environment-management'];
    const rows=names.map(name=>{
      const raw=readFileSync('content/site/pe-comprehensive-management/'+name+'-pillar/article.mdx','utf8');
      const block=raw.match(/<NoteLink\\b[\\s\\S]*?kind="product"[\\s\\S]*?\\/>/)?.[0];
      if(!block)throw Error(name+': product card missing');
      const props=Object.fromEntries([...block.matchAll(/([a-zA-Z]+)="([^"]*)"/g)].map(m=>[m[1],m[2]]));
      return {...props,html:renderToStaticMarkup(React.createElement(NoteLink,props))};
    });process.stdout.write(JSON.stringify(rows));
  `], {cwd:ROOT,encoding:'utf8'}));
  assert.equal(rows.length, 5);
  for (const row of rows) {
    assert.equal(row.imageFamily, 'pe-comprehensive-management-reading');
    assert.match(row.html, /cta-reading-body-v2\.webp/);
    assert.ok(row.html.includes(row.url.split('?')[0]));
    assert.ok(row.html.includes(row.title));
    assert.equal(row.price, undefined);
    assert.doesNotMatch(row.html, /[¥￥]/);
    assert.match(row.html, /data-cta="note"/);
    assert.match(row.html, /data-cta-placement="article-body"/);
  }
});

test('完成画像のバナーに価格・説明を添えず、画像の外に教材名と移動先を文字で出す', () => {
  const rows = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', `
    import React from 'react';
    import {renderToStaticMarkup} from 'react-dom/server';
    import Cta from './src/components/ui/NoteImageCta/NoteImageCta.tsx';
    globalThis.React=React;
    const rows=[false,true].flatMap(compact=>['¥1,480','¥2,980'].map(price=>({compact,price,
      html:renderToStaticMarkup(React.createElement(Cta,{href:'https://note.com/example',
        image:{src:'https://storage.doboku-note.com/posts/test.webp',width:1600,height:800,alt:'教材の内容を見る',
          caption:{title:'年度別PDF教材',description:'商品説明の重複を表示しない',price}},
        trackLabel:'price-change-test',placement:'article-mid',compact}))})));
    process.stdout.write(JSON.stringify(rows));
  `], {cwd:ROOT,encoding:'utf8'}));
  assert.equal(rows.length, 4);
  for (const row of rows) {
    assert.ok(!row.html.includes(row.price));
    assert.ok(!row.html.includes('商品説明の重複を表示しない'));
    const content = row.html.match(/<a\b[^>]*>([\s\S]*?)<\/a>/)[1];
    const visibleText = Array.from(content.matchAll(/>([^<]+)</g), ([, text]) => text).join('').trim();
    assert.match(visibleText, /年度別PDF教材/); // 画像を読めなくても何の教材か分かる
    if (!row.compact) assert.match(visibleText, /note/); // 外へ出ることを文字で示す
    assert.match(content, /<img /);
    assert.match(content, /<img [^>]*alt=""/); // 名前は文字で出すので、画像の読み上げは重ねない
    assert.match(row.html, /data-cta-placement="article-mid"/);
  }
});

test('note CTA は表示インプレッションと配置を計測する', () => {
  const provider = read('src/components/providers/AnalyticsProvider.tsx');
  assert.match(provider, /note_cta_impression/);
  assert.match(provider, /\[data-cta="note"\], \[data-cta="affiliate"\]/);
  // ココナラ CTA も表示回数を送る（クリック率の分母）
  assert.match(provider, /coconala_cta_impression/);
  assert.match(provider, /\[data-cta="affiliate"\], \[data-cta="coconala"\]/);

  const html = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', `
    import React from 'react';
    import { renderToStaticMarkup } from 'react-dom/server';
    import Hero from './src/components/ui/MagazineHeroCta/MagazineHeroCta.tsx';
    import Inline from './src/components/ui/MagazineInlineCard/MagazineInlineCard.tsx';
    import Top from './src/components/ui/MagazineTopBanner/MagazineTopBanner.tsx';
    globalThis.React = React;
    const cases = [
      [Hero, { id: 'pe1-takuitsu-pdf', utmContent: 'tracking-test', placement: 'article-mid' }],
      [Inline, { magazineId: 'pe1-takuitsu-pdf', url: 'https://note.com/example', title: 'PDF', description: '復習', badge: '教材', trackLabel: 'tracking-test', placement: 'article-end' }],
      [Top, { magazineId: 'pe1-takuitsu-pdf', url: 'https://note.com/example', title: 'PDF', badge: '教材', trackLabel: 'tracking-test' }],
    ];
    process.stdout.write(JSON.stringify(cases.map(([C, props]) => renderToStaticMarkup(React.createElement(C, props)))));
  `], { cwd: ROOT, encoding: 'utf8' }));
  assert.equal(html.length, 3);
  for (const [index, source] of html.entries()) {
    assert.match(source, /data-cta="note"/);
    assert.match(source, /data-cta-label="pe1-takuitsu-pdf:tracking-test"/);
    assert.ok(source.includes(`data-cta-placement="${['article-mid', 'article-end', 'article-top'][index]}"`));
    assert.match(source, /href="https:\/\/note.com\//);
    if (index === 0) {
      assert.match(source, /material-front\.webp/);
      assert.match(source, /noteで教材の内容を見る/);
      assert.match(source, /全560問/);
    } else if (index === 1) {
      assert.doesNotMatch(source, /data-note-body-arm/);
      assert.match(source, /復習/);
    } else {
      assert.match(source, /cta-pdf-body-v2\.webp/);
      assert.match(source, /全560問/);
    }
  }
});

test('一次PDFは本文2:1・サイドバー6:5の生成画像をR2から表示する', () => {
  const result = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', `
    import React from 'react';
    import { renderToStaticMarkup } from 'react-dom/server';
    import { getMagazine } from './src/lib/note-magazines.ts';
    import { noteCtaImage } from './src/lib/note-cta-images.ts';
    import Card from './src/components/ui/NoteProductCard.tsx';
    globalThis.React = React;
    const product = getMagazine('pe1-takuitsu-pdf');
    process.stdout.write(JSON.stringify({
      body: noteCtaImage(product.id), tile: noteCtaImage(product.id, 'tile'),
      unrelated: noteCtaImage('unknown-product') ?? null,
      html: renderToStaticMarkup(React.createElement(Card, {product, category:'pe-first-stage', placement:'article-sidebar'})),
    }));
  `], { cwd: ROOT, encoding: 'utf8' }));
  assert.equal(result.body.width / result.body.height, 2);
  assert.equal(result.tile.width / result.tile.height, 6/5);
  assert.match(result.body.src, /^https:\/\/storage\.doboku-note\.com\/posts\//);
  assert.match(result.tile.src, /cta-pdf-sidebar-v3\.webp\?v=[a-f0-9]+$/);
  assert.equal(result.unrelated, null);
  assert.match(result.html, /cta-pdf-sidebar-v3\.webp/);
  assert.match(result.html, /data-cta-label="pe1-takuitsu-pdf"/);
  assert.match(result.html, /data-cta-placement="article-sidebar"/);
  assert.match(result.html, /全560問/);
});

test('1級書き方ガイドの終盤CTAは一意ラベルの小型カード1件', () => {
  const article = read('content/site/civil-construction-1/secondary-experience-writing-guide/article.mdx');
  const cards = [...article.matchAll(/<MagazineCard[^>]+>/g)].map((m) => m[0]);
  assert.equal(cards.length, 1);
  assert.match(cards[0], /id="civil-1-combo-essay"/);
  assert.match(cards[0], /utmContent="secondary-experience-guide-combo"/);
  assert.match(cards[0], /variant="inline"/);
  assert.match(cards[0], /placement="article-end"/);
});

test('教材の案内に金額・割引率・価格指定を入れない。年数と収録数は許す', async () => {
  const { hasProductPrice, noteLinkHasPrice } = await import('../scripts/lib/site-product-copy.mjs');
  for (const text of ['¥4,980', '￥９，８００', '1,980 円', '約２８％ＯＦＦ', '2割引', '単品合計']) {
    assert.ok(hasProductPrice(text), text);
  }
  assert.ok(noteLinkHasPrice('<NoteLink price={amount} />'));
  assert.ok(!noteLinkHasPrice('<NoteLink title="令和3〜8年度 全39記事" />'));
});

test('建設部門11パックの画像説明と解説末尾リンクに金額を出さず、販売先と計測を保つ', async () => {
  const { hasProductPrice } = await import('../scripts/lib/site-product-copy.mjs');
  const { images, html } = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', `
    import React from 'react';
    import {renderToStaticMarkup} from 'react-dom/server';
    import {noteCtaImage} from './src/lib/note-cta-images.ts';
    import AnswerUpsell from './src/components/ui/AnswerUpsell/AnswerUpsell.tsx';
    import data from './config/products.json';
    globalThis.React=React;
    const images=data.products.filter(p=>p.channel==='note' && p.includes?.includes('pe-construction-required-magazine'))
      .map(p=>noteCtaImage(p.id));
    const html=renderToStaticMarkup(React.createElement(AnswerUpsell,{slug:'pe-first-stage-r05-construction'}));
    process.stdout.write(JSON.stringify({images,html}));
  `], {cwd:ROOT,encoding:'utf8'}));
  assert.equal(images.length, 11);
  for (const image of images) {
    assert.ok(image?.alt.includes('必須'));
    assert.ok(!hasProductPrice(image.alt));
    assert.ok(!hasProductPrice(JSON.stringify(image.caption)));
  }
  assert.match(html, /href="https:\/\/note\.com\//);
  assert.match(html, /data-cta-placement="answer"/);
  assert.ok(!hasProductPrice(html));
});
