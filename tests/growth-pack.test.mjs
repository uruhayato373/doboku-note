import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packPeriods, normPath, sourceGroup, foldLanding, foldEvents, foldGsc, foldGscTotal, gscPageScope } from '../scripts/lib/growth-pack.mjs';
import { GrowthPack } from '../scripts/lib/dataset-schemas-analysis.mjs';
import { isoWeekKey, weekPeriod } from '../scripts/lib/business-direction.mjs';

const row = (dims, mets) => ({ dimensionValues: dims.map((value) => ({ value })), metricValues: mets.map((value) => ({ value: String(value) })) });

test('week keys and periods round-trip on ISO boundaries', () => {
  assert.equal(isoWeekKey('2026-09-14'), '2026-W38');
  assert.equal(isoWeekKey('2026-09-20'), '2026-W38');
  assert.equal(isoWeekKey('2027-01-01'), '2026-W53');
  assert.deepEqual(weekPeriod('2026-W38'), { startDate: '2026-09-14', endDate: '2026-09-20' });
  assert.deepEqual(weekPeriod('2026-W53'), { startDate: '2026-12-28', endDate: '2027-01-03' });
  assert.throws(() => weekPeriod('2026-38'));
});

test('the Saturday review week maps to the previous completed Mon–Sun with a 28-day baseline', () => {
  const p = packPeriods({ today: '2026-09-26' });
  assert.equal(p.week, '2026-W38');
  assert.deepEqual(p.period, { startDate: '2026-09-14', endDate: '2026-09-20' });
  assert.deepEqual(p.baseline, { startDate: '2026-08-17', endDate: '2026-09-13', days: 28 });
  assert.equal(packPeriods({ week: '2026-W38' }).period.startDate, '2026-09-14');
});

test('paths and source groups normalise for joining GA4 with GSC', () => {
  assert.equal(normPath('https://doboku-note.com/exam/x/?utm=1#a'), '/exam/x');
  assert.equal(normPath('/'), '/');
  assert.equal(sourceGroup('Organic Search', 'google'), 'google');
  assert.equal(sourceGroup('Organic Search', 'duckduckgo'), 'organic-other');
  assert.equal(sourceGroup('Organic Social', 'x'), 'organic-social');
});

test('AI sources group as ai-assistant whatever channel GA4 assigned', () => {
  const ai = ['openai', 'chatgpt.com'];
  assert.equal(sourceGroup('Organic Search', 'openai', undefined, ai), 'ai-assistant');
  assert.equal(sourceGroup('Referral', 'OpenAI', undefined, ai), 'ai-assistant');
  assert.equal(sourceGroup('AI Assistant', 'chatgpt.com', undefined, ai), 'ai-assistant');
  assert.equal(sourceGroup('AI Assistant', 'unknown-bot', undefined, ai), 'ai-assistant');
  assert.equal(sourceGroup('Referral', 'example.com', undefined, ai), 'referral');
  assert.equal(sourceGroup('Organic Search', 'openai'), 'organic-other', '設定が無ければ従来どおり');
});

test('foldLanding sums week/base per page×group via the named dateRange column', () => {
  const report = {
    dimensionHeaders: ['landingPage', 'sessionSource', 'sessionDefaultChannelGroup', 'dateRange'],
    metricHeaders: ['sessions', 'engagedSessions'],
    rows: [
      row(['/a/', 'google', 'Organic Search', 'week'], [10, 6]),
      row(['/a', 'google', 'Organic Search', 'base'], [30, 20]),
      row(['/a', 'bing', 'Organic Search', 'week'], [5, 1]),
      row(['/a', 'yahoo', 'Organic Search', 'week'], [2, 1]),
    ],
  };
  const out = foldLanding(report);
  const g = out.find((r) => r.page === '/a' && r.group === 'google');
  assert.deepEqual(g, { page: '/a', group: 'google', week: { sessions: 10, engagedSessions: 6 }, base: { sessions: 30, engagedSessions: 20 } });
  assert.equal(out.length, 3);
  assert.throws(() => foldLanding({ ...report, dimensionHeaders: ['landingPage', 'sessionSource', 'sessionDefaultChannelGroup'] }), /dateRange/);
});

test('foldEvents keeps count and users per page×event', () => {
  const report = {
    dimensionHeaders: ['pagePath', 'eventName', 'dateRange'],
    metricHeaders: ['eventCount', 'totalUsers'],
    rows: [row(['/a', 'note_cta_click', 'week'], [3, 2]), row(['/a', 'note_cta_click', 'base'], [8, 5])],
  };
  assert.deepEqual(foldEvents(report), [{ page: '/a', event: 'note_cta_click', week: { count: 3, users: 2 }, base: { count: 8, users: 5 } }]);
});

test('foldGsc compacts rows and keeps truncation', () => {
  const out = foldGsc({
    meta: { dimensions: ['page', 'query'], startDate: '2026-09-14', endDate: '2026-09-20', row_count: 1, truncated: false },
    rows: [{ keys: ['https://doboku-note.com/a/', 'q'], clicks: 1, impressions: 20, ctr: 0.05, position: 7.4444 }],
  });
  assert.deepEqual(out.rows, [{ page: '/a', query: 'q', clicks: 1, impressions: 20, position: 7.4 }]);
  assert.equal(out.truncated, false);
  assert.equal(out.meta.row_count, 1);
});

test('見出しへのリンク（# の URL）の行は表示を足さず、同じ表示として 1 行に寄せる', () => {
  const out = foldGsc({
    meta: { dimensions: ['page', 'query'], startDate: '2026-11-04', endDate: '2026-12-01', row_count: 4, truncated: false },
    rows: [
      { keys: ['https://doboku-note.com/a', 'q'], clicks: 126, impressions: 634, ctr: 0.199, position: 1.8 },
      { keys: ['https://doboku-note.com/a#x', 'q'], clicks: 0, impressions: 625, ctr: 0, position: 2.3 },
      { keys: ['https://doboku-note.com/a#y', 'q'], clicks: 2, impressions: 522, ctr: 0.004, position: 2.3 },
      { keys: ['https://doboku-note.com/b', 'q'], clicks: 1, impressions: 10, ctr: 0.1, position: 5 },
    ],
  });
  assert.deepEqual(out.rows, [
    { page: '/a', query: 'q', clicks: 128, impressions: 634, position: 1.8 },
    { page: '/b', query: 'q', clicks: 1, impressions: 10, position: 5 },
  ]);
});

test('GSC 全体の空応答・指標欠測は 0 集計へ変換しない', () => {
  const meta = { dimensions: [], startDate: '2026-10-05', endDate: '2026-10-11', row_count: 1, truncated: false };
  const row = { clicks: 303, impressions: 5000, ctr: 0.0606, position: 10 };
  assert.deepEqual(foldGscTotal({ meta, rows: [row] }).rows, [row]);
  assert.throws(() => foldGscTotal({ meta, rows: [] }), /取得 0 行/);
  assert.throws(() => foldGscTotal({ meta, rows: [{ ...row, clicks: undefined }] }), /数値の欠測/);
});

test('ページ別の取り方（国の条件の有無）を meta.filters から見分ける（DN-0806）', () => {
  const sec = (filters) => ({ meta: { dimensions: ['page'], ...(filters ? { filters } : {}) } });
  assert.equal(gscPageScope(sec([{ dimension: 'country', operator: 'equals', expression: 'jpn' }])), 'country:jpn');
  assert.equal(gscPageScope(sec([])), 'all-countries');
  assert.equal(gscPageScope(sec()), 'all-countries');
  assert.equal(gscPageScope({ rows: [] }), 'unspecified');

  // 旧パック（W42・国で絞る。実データは週次の取得が消すので、行を 3 行に削った写しを tests/fixtures に持つ）は旧区画 gscPageCoverageWeek を持ったまま型に合い、取れなかったときの ok:false も通る
  const pack = JSON.parse(readFileSync('tests/fixtures/growth-pack-2026-W42.json', 'utf8'));
  assert.equal(gscPageScope(pack.sections.gscPageWeek), 'country:jpn');
  assert.ok(GrowthPack.safeParse(pack).success);
  assert.ok(GrowthPack.safeParse({ ...pack, sections: { ...pack.sections, gscPageCoverageWeek: { ok: false, error: 'quota' } } }).success);
  // 新しいパック: 旧区画なし・国の条件なしのページ別
  const { gscPageCoverageWeek, ...rest } = pack.sections;
  const meta = { ...pack.sections.gscPageWeek.meta, filters: [] };
  const next = { ...pack, sections: { ...rest, gscPageWeek: { ...rest.gscPageWeek, meta }, gscPageBase: { ...rest.gscPageBase, meta: { ...rest.gscPageBase.meta, filters: [] } } } };
  assert.ok(GrowthPack.safeParse(next).success);
  assert.equal(gscPageScope(next.sections.gscPageWeek), 'all-countries');
});
