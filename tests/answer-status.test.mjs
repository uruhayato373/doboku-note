/** answer-status.test.mjs — 解答速報の先頭の区画: 5 つの状態の言い方と、記事が題名の直下に置き、移動先が実在することを固定する */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadTsModule } from './lib/load-ts.mjs';
import { extractHeadings } from '../src/lib/heading-id.mjs';

const { answerStatus } = await loadTsModule('src/lib/answer-status.ts');
const base = { state: 'unreleased', checkedOn: '2026-12-26', official: { href: 'https://example.jp/', label: '主催者' }, detail: '合格発表と同時に掲載されます。', jumps: [{ href: '#a', label: '自己採点' }] };

test('未発表・速報・確定・訂正・公表なしで、公式の正解かどうかを言い分ける', () => {
  assert.match(answerStatus(base).heading, /まだ発表されていません/);
  for (const state of ['preliminary', 'not-released']) assert.match(answerStatus({ ...base, state }).answers, /公式の(正解|解答)ではありません/);
  assert.match(answerStatus({ ...base, state: 'confirmed' }).answers, /書き写した/);
  assert.match(answerStatus({ ...base, state: 'corrected' }).answers, /数え直して/);
  assert.equal(answerStatus(base).checkedLabel, '2026年12月26日に確認');
});

test('状態・確認日・公式ページ・補足・移動先が欠けた記事は、ビルドで止まる', () => {
  for (const bad of [{ state: 'done' }, { checkedOn: '12月26日' }, { official: { href: 'http://example.jp', label: 'x' } }, { detail: ' ' }, { jumps: [] }, { jumps: [{ href: 'https://example.jp', label: 'x' }] }]) {
    assert.throws(() => answerStatus({ ...base, ...bad }), /AnswerStatus/);
  }
});

test('解答速報の 4 ページと次年度の型は、本文の最初に状態の区画を置き、ページ内の移動先が実在する', () => {
  const pages = ['concrete-engineer/guide-r08-answers', 'concrete-chief-engineer/guide-r08-answers', 'pe-first-stage/guide-r08-answers', 'civil-construction-2/guide-r08-secondary-answers', 'pe-first-stage/guide-r09-answers'];
  for (const page of pages) {
    const body = readFileSync(`content/site/${page}/article.mdx`, 'utf8').split(/^---$/m).slice(2).join('---').trim();
    assert.ok(body.startsWith('<AnswerStatus'), `${page}: 題名の直下に無い`);
    const ids = new Set(extractHeadings(body, { minLevel: 2, maxLevel: 3 }).map((h) => h.id));
    const jumps = [...body.slice(0, body.indexOf('/>')).matchAll(/href: "#([^"]+)"/g)].map((m) => m[1]);
    assert.ok(jumps.length >= 2, page);
    for (const id of jumps) assert.ok(ids.has(id), `${page}: 見出しが無い #${id}`);
  }
});

test('翌年度へ切り替えても旧年度の URL は公開のまま残り、次年度の型は非公開で正答を持ち込まない', () => {
  const read = (page) => readFileSync(`content/site/${page}/article.mdx`, 'utf8');
  const redirects = readFileSync('public/_redirects', 'utf8').split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split(/\s+/)[0]);
  for (const page of ['concrete-engineer/guide-r08-answers', 'concrete-chief-engineer/guide-r08-answers', 'pe-first-stage/guide-r08-answers', 'civil-construction-2/guide-r08-secondary-answers']) {
    assert.match(read(page), /^published: true$/m, `${page}: 旧年度のページを下げない`);
    const [category, slug] = page.split('/');
    assert.ok(!redirects.some((from) => from.startsWith(`/exam/${category}/`) && from.endsWith(`/${slug.replace(/^guide-/, '')}`)), `${page}: 旧年度の URL を転送しない`);
  }
  const next = read('pe-first-stage/guide-r09-answers');
  assert.match(next, /^published: false$/m);
  assert.match(next, /state="unreleased"/);
  assert.ok(!/r08-|令和8年度/.test(next), '前年度の内容が残っている');
});
