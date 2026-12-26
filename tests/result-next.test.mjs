/** result-next.test.mjs — 解答速報の「採点のあとの進み方」: 行き先の必須、復習リストの読み戻し、発表の前後、4 ページの行き先の実在 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { loadTsModule } from './lib/load-ts.mjs';
import { extractHeadings } from '../src/lib/heading-id.mjs';

const { checkResultNext, isAfterResult, parseReview, reviewKey } = await loadTsModule('src/lib/result-next.ts');
const review = [{ href: '/exam/x', label: '材料' }, { href: '#a', label: '施工' }];
const base = { id: 'concrete-engineer-r08', forward: [{ href: '#f', label: '次' }], review, wait: [{ href: '#w', label: '待つ' }] };

test('3 つの道のどれかが空・外部リンク・年度のない名前・行き先の重なりは、ビルドで止まる', () => {
  assert.equal(checkResultNext(base), base);
  for (const bad of [{ forward: [] }, { review: [] }, { wait: [] }, { id: 'concrete-engineer' }, { wait: [{ href: 'https://example.jp', label: 'x' }] }, { review: [review[0], review[0]] }]) {
    assert.throws(() => checkResultNext({ ...base, ...bad }), /ResultNext/);
  }
});

test('復習リストは年度ごとに分かれ、壊れた値・消えた行き先・点数を持ち込まない', () => {
  assert.notEqual(reviewKey('concrete-engineer-r08'), reviewKey('concrete-engineer-r09'));
  assert.deepEqual(parseReview('["#a","/exam/x","/gone",70]', review), ['/exam/x', '#a']);
  for (const raw of [null, '', '{', '{"a":1}', '"#a"']) assert.deepEqual(parseReview(raw, review), []);
});

test('発表の日までは「過ぎた」と言わず、翌日から切り替わる。日付が未発表なら切り替えない', () => {
  assert.equal(isAfterResult('2027-01-14', '2027-01-15'), false);
  assert.equal(isAfterResult('2027-01-15', '2027-01-15'), false);
  assert.equal(isAfterResult('2027-01-16', '2027-01-15'), true);
  assert.equal(isAfterResult('2027-06-01', null), false);
  assert.equal(isAfterResult('2026-12-26', '0000-00-00'), true); // 台帳が翌年度の日付に替わった記事
});

test('解答速報の 4 ページに置き、行き先が実在する', () => {
  const index = JSON.parse(readFileSync('config/exam-calendar.json', 'utf8')).exams;
  for (const page of ['concrete-engineer/guide-r08-answers', 'concrete-chief-engineer/guide-r08-answers', 'pe-first-stage/guide-r08-answers', 'civil-construction-2/guide-r08-secondary-answers']) {
    const body = readFileSync(`content/site/${page}/article.mdx`, 'utf8');
    const block = body.slice(body.indexOf('<ResultNext')).split('\n/>')[0];
    const exam = block.match(/exam="([^"]+)"/)[1];
    const event = block.match(/event="([^"]+)"/)[1];
    assert.ok(index[exam].events[event] ?? index[exam].periods?.[event], page);
    const ids = new Set(extractHeadings(body, { minLevel: 2, maxLevel: 3 }).map((h) => h.id));
    const hrefs = [...block.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]);
    assert.ok(hrefs.length >= 7, `${page}: ${hrefs.length}`);
    for (const href of hrefs) {
      if (href.startsWith('#')) assert.ok(ids.has(href.slice(1)), `${page}: 見出しが無い ${href}`);
      else {
        const [, , category, group, slug] = href.split('/');
        assert.ok(existsSync(`content/site/${category}/${group}-${slug}/article.mdx`), `${page}: ${href}`);
      }
    }
  }
});
