// tests/note-body-experiment.test.mjs
//
// EXP-081（本文中の note 案内の新カード／文字の A/B・記事末は対象外）の割り当て・ラベル・集計と、部品・CSS・<head> への配線を固定する。
// 守りたい事故: 両方の案が見える（表示が二重に数えられる）／JS が無いと何も見えない／案のラベルが読めず集計から漏れる。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { parse } from 'node-html-parser';

import {
  NOTE_BODY_VARIANT_KEY,
  NOTE_BODY_VARIANT_SCRIPT,
  assignNoteBodyVariant,
  noteBodyExperimentLabel,
  parseNoteBodyExperimentLabel,
} from '../src/lib/note-body-experiment.mjs';
import { summarizeNoteBodyExperiment } from '../scripts/lib/note-body-experiment-report.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
};

test('保存済みの案を使い、無ければ半々で決めて保存する。保存できなくても案は返る', () => {
  assert.equal(assignNoteBodyVariant(memory({ [NOTE_BODY_VARIANT_KEY]: 'text' })), 'text');
  const s = memory();
  assert.equal(assignNoteBodyVariant(s, () => 0.2), 'study');
  assert.equal(s.m.get(NOTE_BODY_VARIANT_KEY), 'study');
  assert.equal(assignNoteBodyVariant(memory(), () => 0.7), 'text');
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.equal(assignNoteBodyVariant(broken, () => 0.9), 'text');
});

test('<head> のスクリプトは同じ鍵で案を決めて <html> に書き、localStorage が使えなくても止まらない', () => {
  for (const [stored, random, want] of [['text', 0.1, 'text'], [null, 0.1, 'study'], [null, 0.9, 'text']]) {
    const attrs = {};
    const store = memory(stored ? { [NOTE_BODY_VARIANT_KEY]: stored } : {});
    vm.runInNewContext(NOTE_BODY_VARIANT_SCRIPT, {
      localStorage: store,
      Math: { random: () => random },
      document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } },
    });
    assert.equal(attrs['data-note-body-variant'], want);
  }
  const attrs = {};
  vm.runInNewContext(NOTE_BODY_VARIANT_SCRIPT, {
    localStorage: { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } },
    Math: { random: () => 0.9 },
    document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } },
  });
  assert.equal(attrs['data-note-body-variant'], 'text');
});

test('ラベルは案・置き場所・CTA ラベルを持ち、往復できる', () => {
  const label = noteBodyExperimentLabel('text', 'article-body', 'civil-2-pastexam-essay:secondary-r07-q1');
  assert.deepEqual(parseNoteBodyExperimentLabel(label), { experiment: 'EXP-081', variant: 'text', placement: 'article-body', ctaLabel: 'civil-2-pastexam-essay:secondary-r07-q1', productId: 'civil-2-pastexam-essay' });
  assert.equal(parseNoteBodyExperimentLabel('EXP-053|text|article-body|a:x'), null);
  assert.equal(parseNoteBodyExperimentLabel('EXP-081|study|article-end|a:x'), null);
  assert.equal(NOTE_BODY_VARIANT_KEY, 'doboku-note:EXP-081:variant');
  assert.equal(parseNoteBodyExperimentLabel('EXP-048:B:buildjob:article-mid'), null);
  assert.equal(parseNoteBodyExperimentLabel('EXP-081|photo|article-body|x:y'), null);
});

test('集計は案ごと・置き場所ごとに表示とクリックを合わせ、表示 0 の案はクリック率を出さない', () => {
  const rows = [
    { label: 'EXP-053|text|article-body|a:x', eventName: 'note_body_experiment_click', eventCount: 99 },
    { label: 'EXP-081|text|article-end|a:x', eventName: 'note_body_experiment_click', eventCount: 99 },
    { label: noteBodyExperimentLabel('study', 'article-body', 'a:x'), eventName: 'note_body_experiment_impression', eventCount: 200 },
    { label: noteBodyExperimentLabel('study', 'article-body', 'a:x'), eventName: 'note_body_experiment_click', eventCount: 2 },
    { label: noteBodyExperimentLabel('study', 'article-mid', 'b:y'), eventName: 'note_body_experiment_impression', eventCount: 100 },
    { label: 'EXP-081|study|article-body|reading', eventName: 'note_body_experiment_view', eventCount: 5 },
    { label: 'EXP-081|study|article-body|reading', eventName: 'note_body_experiment_end', eventCount: 3 },
    { label: 'a:x', eventName: 'note_cta_impression', eventCount: 999 },
  ];
  const s = summarizeNoteBodyExperiment(rows);
  assert.deepEqual(s.arms.find((a) => a.variant === 'study'), { variant: 'study', impressions: 300, clicks: 2, ctr: 2 / 300 });
  assert.deepEqual(s.arms.find((a) => a.variant === 'text'), { variant: 'text', impressions: 0, clicks: 0, ctr: null });
  assert.deepEqual(s.reading.find(r => r.variant === 'study'), { variant: 'study', views: 5, ends: 3, endRate: 0.6 });
  assert.equal(s.reading.find(r => r.variant === 'text').endRate, null);
  assert.equal(s.byPlacement.length, 2);
});

test('部品は画像があるとき両方の案を描き、CSS が片方だけを隠し、<head> が割り当てを読み込む', () => {
  for (const f of ['src/components/ui/MagazineHeroCta/MagazineHeroCta.tsx', 'src/components/ui/MagazineInlineCard/MagazineInlineCard.tsx']) {
    const src = readFileSync(join(ROOT, f), 'utf8');
    assert.match(src, /data-note-body-arm="study"/, f);
    assert.match(src, /data-note-body-arm="text"/, f);
  }
  const css = readFileSync(join(ROOT, 'src/styles/globals.css'), 'utf8');
  assert.ok(css.includes('html:not([data-note-body-variant="study"]) [data-note-body-arm="study"]'));
  assert.ok(css.includes('html[data-note-body-variant="study"] [data-note-body-arm="text"]'));
  assert.match(readFileSync(join(ROOT, 'src/app/layout.tsx'), 'utf8'), /NOTE_BODY_VARIANT_SCRIPT/);
  const provider = readFileSync(join(ROOT, 'src/components/providers/AnalyticsProvider.tsx'), 'utf8');
  assert.match(provider, /note_body_experiment_impression/);
  assert.match(provider, /note_body_experiment_click/);
});

test('本文の2案は商品・リンク・計測が同一で、記事末とテーマページには実験の印を付けない', () => {
  const cases = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', `
    import React from 'react';
    import {renderToStaticMarkup} from 'react-dom/server';
    import Card from './src/components/ui/MagazineCard/MagazineCard.tsx';
    globalThis.React = React;
    const rows = ['inline','hero'].flatMap(variant => ['article-body','article-mid','article-end','topic-page'].map(placement => {
      const props = {id:'pe-oral-general-guide',utmContent:'oral',placement,variant};
      return {placement,html:renderToStaticMarkup(React.createElement(Card,props))};
    }));
    process.stdout.write(JSON.stringify(rows));
  `], {cwd:ROOT, encoding:'utf8'}));
  assert.equal(cases.length, 8);
  for (const {placement,html} of cases) {
    const dom = parse(html);
    const links = [...dom.querySelectorAll('a[data-cta="note"]')];
    const tested = placement === 'article-body' || placement === 'article-mid';
    assert.equal(links.length, tested ? 2 : 1);
    assert.equal(new Set(links.map(a => a.getAttribute('href'))).size, 1);
    for (const a of links) {
      assert.match(a.getAttribute('href'), /^https:\/\/note\.com\/dobokunote\/n\/n1fcaf65dc75b/);
      assert.equal(a.getAttribute('data-cta-label'), 'pe-oral-general-guide:oral');
      assert.equal(a.getAttribute('data-cta-placement'), placement);
    }
    assert.deepEqual([...dom.querySelectorAll('[data-note-body-arm]')].map(n => n.getAttribute('data-note-body-arm')), tested ? ['study','text'] : []);
    if (tested) {
      assert.match(links[0].textContent, /総監を除く全部門/);
      assert.match(links[0].textContent, /noteで教材の内容を見る/);
      assert.doesNotMatch(links[0].textContent, /建設部門|円/);
    }
    if (placement === 'article-end') assert.doesNotMatch(html, /material-front|cta-general-oral-body/);
  }
});
