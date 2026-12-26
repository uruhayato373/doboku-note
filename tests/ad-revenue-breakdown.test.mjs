/** ad-revenue-breakdown.test.mjs — 広告収益の内訳で、欠測・打ち切り・別ホスト・重複・片群の欠けを、足したり 0 にしたりしないことを固定する */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { armOnDate, byPageClass, compareArms, eventsPer1000Sessions, explainChange, foldPages, joinInventory, namedRows, noRowReason, parseInventory, placementBreakdown, provisionalReason, redirectLookup, reportIssues, sensitivity, splitFlash, unallocated } from '../scripts/lib/ad-revenue-breakdown.mjs';
import { runReportAll } from '../scripts/lib/ga4-client.mjs';

const ORIGIN = 'https://doboku-note.com';
const METRICS = ['totalAdRevenue', 'publisherAdImpressions', 'screenPageViews'];
const raw = (dims, ...values) => ({ dimensionValues: dims.map((value) => ({ value })), metricValues: values.map((v) => ({ value: String(v) })) });
const report = (rows, over = {}) => ({ rows, rowCount: rows.length, truncated: false, metadata: null, dimensionHeaders: ['pageLocation'], metricHeaders: METRICS, ...over });
const page = (p, totalAdRevenue, screenPageViews, publisherAdImpressions = 0) => ({ page: p, totalAdRevenue, screenPageViews, publisherAdImpressions });

test('500 行を超えるページ別も、ページングで最後まで読む', async () => {
  const total = 1234;
  const client = { runReport: async ({ limit, offset }) => [{ rowCount: total, dimensionHeaders: [{ name: 'pageLocation' }], metricHeaders: METRICS.map((name) => ({ name })), rows: Array.from({ length: Math.min(limit, total - offset) }, (_, i) => raw([`${ORIGIN}/p${offset + i}`], 1, 1, 1)) }] };
  const all = await runReportAll(client, {}, { pageSize: 500 });
  assert.equal(all.rows.length, total);
  assert.deepEqual(reportIssues(all), []);
  assert.match(reportIssues(await runReportAll(client, {}, { pageSize: 500, maxRows: 500 })).join(), /打ち切り（500 \/ 1234 行）/);
});

test('打ち切り・途中で欠けたページング・しきい値・その他への集約・重複・未取得は、理由を出す', () => {
  const row = raw([`${ORIGIN}/a`], 1, 1, 1);
  assert.deepEqual(reportIssues(null), ['未取得']);
  assert.match(reportIssues(report([row], { rowCount: 3 })).join(), /打ち切り/);
  assert.match(reportIssues(report([row], { metadata: { subjectToThresholding: true } })).join(), /しきい値/);
  assert.match(reportIssues(report([row], { metadata: { dataLossFromOtherRow: true } })).join(), /その他/);
  assert.match(reportIssues(report([raw(['(other)'], 1, 1, 1)])).join(), /\(other\)/);
  assert.match(reportIssues(report([row, row])).join(), /重複 1/);
  assert.match(reportIssues(report([raw([`${ORIGIN}/a`], 'x', 1, 1)])).join(), /数でない/);
  assert.deepEqual(reportIssues(report([])), [], '0 行は打ち切りではない（0 件かは呼び出し側が別に見る）');
});

test('クエリ・見出し・末尾の / の違いは 1 ページに寄せ、別ホストと読めない URL は足さない', () => {
  const rows = namedRows(report([
    raw([`${ORIGIN}/a`], 1, 10, 100), raw([`${ORIGIN}/a/?utm=x`], 2, 20, 200), raw([`${ORIGIN}/a#top`], 3, 30, 300),
    raw([ORIGIN + '/'], 4, 40, 400), raw(['http://localhost:3025/a'], 9, 9, 9), raw(['(not set)'], 5, 5, 5),
  ]));
  const { pages, excluded } = foldPages(rows, { origin: ORIGIN, metrics: METRICS });
  assert.deepEqual(pages.map((p) => [p.page, p.totalAdRevenue, p.screenPageViews, p.urls]), [['/a', 6, 600, 3], ['/', 4, 400, 1]]);
  assert.equal(excluded.rows, 2);
  assert.equal(excluded.totalAdRevenue, 14);
});

test('端末で分けたページを足しても、ページの合計を超えない（タブレットも含む）', () => {
  const rows = [['desktop', 5], ['mobile', 3], ['tablet', 1]].map(([deviceCategory, v]) => ({ pageLocation: `${ORIGIN}/a`, deviceCategory, totalAdRevenue: v, publisherAdImpressions: v, screenPageViews: v }));
  const { pages } = foldPages(rows, { origin: ORIGIN, metrics: METRICS, keys: ['deviceCategory'] });
  assert.equal(pages.length, 3);
  assert.equal(splitFlash(pages).all.totalAdRevenue, 9);
});

test('現行ページとの突き合わせ: 行なしは 0 円にせず数え、旧 URL は根拠があるときだけ別に数える', () => {
  const pages = [page('/a', 5, 50), page('/old', 2, 20), page('/gone', 1, 10)];
  const r = joinInventory(pages, ['/a', '/b', '/new'], new Map([['/old', '/new']]));
  assert.deepEqual(r.matched.map((p) => p.page), ['/a']);
  assert.deepEqual(r.noRow, ['/b', '/new'], '転送元の値を転送先に足していない');
  assert.deepEqual(r.redirected.map((p) => p.page), ['/old']);
  assert.deepEqual(r.outside.map((p) => p.page), ['/gone']);
});

test('ホスト全体とページ合計の差は残し、ホスト全体が無ければ 0 と言わない', () => {
  assert.ok(Math.abs(unallocated({ totalAdRevenue: 4660.35 }, [page('/a', 4658.29, 1)]) - 2.06) < 1e-9);
  assert.equal(unallocated(null, [page('/a', 1, 1)]), null);
});

test('速報と速報以外を分け、閲覧 0 の千PV当たりは出さない', () => {
  const r = splitFlash([page('/exam/x/guide/r08-secondary-answers', 90, 900), page('/b', 10, 200)]);
  assert.deepEqual([r.flash.totalAdRevenue, r.evergreen.totalAdRevenue, r.evergreen.rpm], [90, 10, 50]);
  assert.equal(splitFlash([page('/b', 0, 0)]).evergreen.rpm, null);
});

const arm = (totalAdRevenue, sessions) => ({ totalAdRevenue, sessions });
const assigned = { control: 10, change: 10 };
test('群別: 重複しない訪問で割り、両方の群を見た訪問を数える', () => {
  const r = compareArms({ control: arm(100, 1000), change: arm(120, 1000), union: arm(220, 1900), assigned });
  assert.deepEqual(r.issues, []);
  assert.ok(Math.abs(r.difference - 0.2) < 1e-9);
  assert.equal(r.mixedSessions, 100);
  assert.ok(Math.abs(r.mixedRate - 100 / 1900) < 1e-9);
});

test('群別: 片群の欠け・訪問 0・割り当てなし・窓の違い・戻した後の混入では差を出さない', () => {
  const ok = { control: arm(100, 1000), change: arm(120, 1000), union: arm(220, 1900), assigned };
  for (const [over, reason] of [
    [{ change: null }, /取れない/], [{ union: null }, /数えられない/], [{ change: arm(0, 0) }, /訪問が 0/],
    [{ assigned: { control: 0, change: 2 } }, /前後の比較/], [{ union: arm(220, 2100) }, /全体より少ない/], [{ exposedAfterRevert: 3 }, /戻した後/],
  ]) {
    const r = compareArms({ ...ok, ...over });
    assert.equal(r.difference, null);
    assert.match(r.issues.join(), reason);
  }
  assert.equal(compareArms({ ...ok, change: null }).change, null, '欠けた群を 0 円にしない');
});

test('開始前と切り戻した日からは、どちらの群にも数えない', () => {
  const span = { startedOn: '2027-01-08', revertedOn: '2027-01-20' };
  assert.deepEqual(['2027-01-07', '2027-01-08', '2027-01-19', '2027-01-20'].map((d) => armOnDate('change', d, span)), [null, 'change', 'change', null]);
  assert.equal(armOnDate('change', '2027-03-01', { startedOn: '2027-01-08' }), 'change');
  assert.equal(armOnDate(null, '2027-01-10', span), null);
});

test('感度計算は提案の §1 の値を再現する', () => {
  const s = sensitivity({ evergreenRevenueYen: 2429.02, evergreenJapanRpm: 90.2, railRevenueYen: 618.23 });
  assert.deepEqual([Math.round(s.evergreenUp10Percent), Math.round(s.japanPer1000Views), Math.round(s.viewsForExtra1000Yen / 100) * 100, Math.round(s.railUp20Percent)], [243, 90, 11100, 124]);
});

test('収益の増減は、閲覧数の変化と単価の変化に過不足なく分かれる。片方が 0・欠測なら分けない', () => {
  const before = { totalAdRevenue: 100, screenPageViews: 1000 }, after = { totalAdRevenue: 90, screenPageViews: 1500 };
  const c = explainChange(before, after);
  assert.ok(Math.abs(c.byViews + c.byRpm - c.total) < 1e-9);
  assert.ok(c.byViews > 0 && c.byRpm < 0);
  assert.equal(explainChange(before, { totalAdRevenue: 0, screenPageViews: 0 }), null);
  assert.equal(explainChange(undefined, after), null);
});

test('操作の数は訪問あたりにそろえ、取れないときは 0 回にしない', () => {
  assert.deepEqual(eventsPer1000Sessions([{ eventName: 'body_link_click', eventCount: 5 }], 200), { body_link_click: { count: 5, per1000: 25 } });
  assert.equal(eventsPer1000Sessions(null, 200), null);
  assert.equal(eventsPer1000Sessions([], 0), null);
});

test('一覧の分類ごとに足し、行が無いページは件数だけ数える', () => {
  const inventory = parseInventory(`\uFEFFURL,分類,ID\n${ORIGIN}/,ホーム,x\n${ORIGIN}/a/,実務,y\n"/b",実務\n/c\n`, ORIGIN);
  assert.deepEqual([...inventory], [['/', 'ホーム'], ['/a', '実務'], ['/b', '実務'], ['/c', null]]);
  const c = byPageClass([page('/a', 4, 100), page('/', 1, 10)], ['/b', '/c'], inventory);
  assert.deepEqual([c['実務'].totalAdRevenue, c['実務'].pages, c['実務'].noRow, c['実務'].rpm], [4, 1, 1, 40]);
  assert.deepEqual([c['分類なし'].noRow, c['分類なし'].rpm, c['ホーム'].pages], [1, null, 1]);
});

test('_redirects の旧 URL（route の表・固定・動的）は、転送先が一覧にあるときだけ別に数える', () => {
  const redirects = redirectLookup('# route /docs/x-a /exam/x/a\n/docs/x-* /exam/x/:splat 301\n/category/old /exam/x 301\n');
  const r = joinInventory([page('/docs/x-a', 1, 1), page('/category/old', 1, 1), page('/docs/x-zzz', 1, 1)], ['/exam/x/a', '/exam/x'], redirects);
  assert.deepEqual(r.redirected.map((p) => p.page), ['/docs/x-a', '/category/old']);
  assert.deepEqual(r.outside.map((p) => p.page), ['/docs/x-zzz']);
  assert.equal(r.matched.length, 0, '旧 URL の値を現行へ足さない');
});

test('行が無いページは、転送・書き出しなし・noindex・正規 URL・公開日で分け、分からないものは原因未特定のまま', () => {
  const at = { redirects: redirectLookup('/old /a 301'), startDate: '2026-11-27', endDate: '2026-12-24' };
  const html = (published, extra = '') => `<link rel="canonical" href="${ORIGIN}/a"/>${extra}<script type="application/ld+json">{"datePublished":"${published}"}</script>`;
  const reason = (path, h) => noRowReason(path, { ...at, html: h });
  assert.match(reason('/old', null), /転送元/);
  assert.match(reason('/a', null), /書き出しにも記事にも無い/);
  assert.match(noRowReason('/a', { ...at, html: null, publishedAt: '2026-01-01' }), /書き出しが古い/);
  assert.match(noRowReason('/a', { ...at, html: null, publishedAt: '2026-12-10' }), /途中で公開/);
  assert.match(reason('/a', `<script type="application/ld+json">{"datePublished": "2026-12-10"}</script>`), /途中で公開/);
  assert.equal(reason('/a', html('2026-01-01', '<meta name="robots" content="noindex, follow"/>')), 'noindex');
  assert.match(reason('/b', html('2026-01-01')), /正規 URL/);
  assert.match(reason('/a', html('2026-12-25')), /後に公開/);
  assert.match(reason('/a', html('2026-12-01')), /途中で公開/);
  assert.match(reason('/a', html('2026-01-01')), /原因未特定（期間の前/);
  assert.match(reason('/a', `<link rel="canonical" href="${ORIGIN}/a"/>`), /公開日が分からない/);
});

test('適用件数と除外理由: 1 ページは適用か理由 1 つのどちらかに数える', () => {
  const base = { slug: 'x-guide-a', docGroup: 'guide', category: 'pe-first-stage', career: false, h2Count: 6, bodyLength: 100, toc: true, groupEnd: null };
  const pages = [base, { ...base, career: true }, { ...base, h2Count: 20 }, { ...base, bodyLength: 9000 }, { ...base, toc: false }, { ...base, docGroup: 'primary' }, { ...base, slug: 'x-guide-r08-answers' }];
  const r = placementBreakdown('rail-first', pages);
  assert.equal(r.usedCount, 1);
  assert.equal(r.usedCount + Object.values(r.excluded).reduce((a, b) => a + b, 0), pages.length);
  assert.deepEqual(r.excluded, { '転職の記事': 1, '見出しの数が範囲外': 1, 'C3 を優先する': 1, '目次が無い': 1, '案の対象の種類でない': 1, '当日の速報ページ': 1 });
  const exam = { ...base, slug: 'pe-comprehensive-management-r05-primary' };
  assert.deepEqual(placementBreakdown('exam-group-end', [exam, { ...exam, groupEnd: 15 }]).excluded, { '安全な位置が無い': 1 });
});

test('遅れて確定する値: 期間の末尾が 2 日未満なら確定前と言う', () => {
  assert.equal(provisionalReason('2026-12-24', '2026-12-26'), null);
  assert.match(provisionalReason('2026-12-25', '2026-12-26'), /確定前/);
  assert.match(provisionalReason('2026-12-26', '2026-12-26'), /確定前/);
});
