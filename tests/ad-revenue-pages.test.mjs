/**
 * ad-revenue-pages.test.mjs — 広告収益の比較で、計測開始前・打ち切り・窓ずれを候補にしないことと、解答速報を分けることを固定する
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankRevenuePages, revenueWindowIssues } from '../scripts/lib/ad-revenue-pages.mjs';

const meta = (over) => ({ startDate: '2026-11-23', endDate: '2026-12-20', truncated: false, ...over });
const rev = (rows = [], over) => ({ meta: meta(over), rows });
const row = (page, totalAdRevenue, screenPageViews) => ({ page, totalAdRevenue, screenPageViews });

test('リンク初日から 28 日で窓が揃えば比べられる', () => {
  assert.deepEqual(revenueWindowIssues(rev(), { meta: meta(), rows: [] }), []);
});

test('計測開始前・28日でない・打ち切り・訪問の窓ずれ・未取得は、それぞれ理由を出す', () => {
  const visits = { meta: meta(), rows: [] };
  assert.match(revenueWindowIssues(rev([], { startDate: '2026-11-22', endDate: '2026-12-19' }), visits).join(), /計測の開始日.*訪問の窓/);
  assert.match(revenueWindowIssues(rev([], { startDate: '2026-12-14' }), visits).join(), /7日/);
  assert.match(revenueWindowIssues(rev([], { truncated: true }), visits).join(), /打ち切られ/);
  assert.match(revenueWindowIssues(null, visits).join(), /無い/);
  assert.match(revenueWindowIssues(rev(), null).join(), /訪問が無い/);
});

test('解答速報を常設と分け、訪問が無いページを 0 にせず、PV の少ないページの千PV当たりを出さない', () => {
  const r = rankRevenuePages(
    rev([row('/a', 5, 40), row('/exam/x/guide/r08-answers', 90, 900), row('/exam/x/guide/r08-secondary-answers', 9, 90), row('/b', 10, 100)]),
    { meta: meta(), rows: [{ page: '/b', sessions: 80, engagementRate: 0.8, averageSessionDuration: 60 }] },
  );
  assert.deepEqual(r.flash.map((x) => x.page), ['/exam/x/guide/r08-answers', '/exam/x/guide/r08-secondary-answers']);
  assert.deepEqual(r.evergreen.map((x) => [x.page, x.revenuePer1000Views, x.sessions]), [['/b', 100, 80], ['/a', null, null]]);
  assert.equal(r.total.evergreen.revenueYen, 15);
});
