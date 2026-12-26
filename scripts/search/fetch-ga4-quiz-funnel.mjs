#!/usr/bin/env node
/** 1級土木 無料演習のPhase 0ファネルをGA4 Data APIから取得する。 */
import { BetaAnalyticsDataClient } from '@google-analytics/data';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { reportIdOf, writeReport } from '../lib/metric-reports.mjs';
import { loadLocalEnv } from '../lib/local-env.mjs';
import { resolveWindow } from '../lib/ga4-snapshot.mjs';
import { pageFilter } from '../lib/ga4-client.mjs';
import { QUIZ_FUNNEL_EVENT_NAMES, quizFunnelRows } from '../lib/quiz-premium-funnel.mjs';

loadLocalEnv();

const PAGE_PATH = '/tools/kakomon-quiz';
// 技術士一次の演習。有料化の判定（PAGE_PATH）には混ぜず、復習・2回目の完了・記述への移動を数えるために別の行で取る
const PE_PAGE_PATH = '/tools/kakomon-quiz/pe-first-stage';
const argv = process.argv.slice(2);
const value = (flag, fallback) => {
  const index = argv.indexOf(flag);
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
};
const days = Number(value('--days', '28'));
if (!Number.isInteger(days) || days < 1 || days > 365) {
  throw new Error('--days は1〜365の整数で指定してください');
}

function clientFromEnv() {
  const keyPath = process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH;
  const propertyId = process.env.GA4_PROPERTY_ID;
  if (!keyPath || !propertyId || !existsSync(keyPath)) {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_KEY_PATH / GA4_PROPERTY_ID と鍵実体が必要です');
  }
  return {
    client: new BetaAnalyticsDataClient({ credentials: JSON.parse(readFileSync(keyPath, 'utf8')) }),
    property: `properties/${propertyId}`,
  };
}

const filterFor = (pagePath) => ({
  andGroup: {
    expressions: [
      { filter: { fieldName: 'eventName', inListFilter: { values: QUIZ_FUNNEL_EVENT_NAMES } } },
      pageFilter(pagePath),
      { filter: { fieldName: 'country', stringFilter: { matchType: 'EXACT', value: 'Japan' } } },
    ],
  },
});
const eventFilter = filterFor(PAGE_PATH);

async function run() {
  const { client, property } = clientFromEnv();
  const { startDate, endDate, windowKind } = resolveWindow({ days });
  const [summary] = await client.runReport({
    property,
    dateRanges: [{ startDate, endDate }],
    dimensions: [{ name: 'eventName' }],
    metrics: [{ name: 'eventCount' }, { name: 'totalUsers' }],
    dimensionFilter: eventFilter,
    orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
    limit: 100,
  });

  let placementRows = [];
  let placementStatus = 'available';
  try {
    const [placement] = await client.runReport({
      property,
      dateRanges: [{ startDate, endDate }],
      dimensions: [{ name: 'eventName' }, { name: 'customEvent:cta_placement' }],
      metrics: [{ name: 'eventCount' }],
      dimensionFilter: eventFilter,
      orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
      limit: 200,
    });
    placementRows = (placement.rows ?? []).map((row) => ({
      eventName: row.dimensionValues?.[0]?.value ?? '',
      placement: row.dimensionValues?.[1]?.value ?? '',
      eventCount: Number(row.metricValues?.[0]?.value ?? 0),
    }));
  } catch (error) {
    placementStatus = /customEvent:cta_placement|valid.*dimension/i.test(String(error?.message ?? error))
      ? 'custom_dimension_unavailable'
      : 'request_failed';
  }

  const [pe] = await client.runReport({
    property,
    dateRanges: [{ startDate, endDate }],
    dimensions: [{ name: 'eventName' }],
    metrics: [{ name: 'eventCount' }, { name: 'totalUsers' }],
    dimensionFilter: filterFor(PE_PAGE_PATH),
    limit: 100,
  });

  // 端末別（deviceCategory）。人数は端末ごとの重複排除なので、端末の合計は全体の人数と一致しない
  const byDevice = async (pagePath) => {
    const [report] = await client.runReport({
      property,
      dateRanges: [{ startDate, endDate }],
      dimensions: [{ name: 'eventName' }, { name: 'deviceCategory' }],
      metrics: [{ name: 'eventCount' }, { name: 'totalUsers' }],
      dimensionFilter: filterFor(pagePath),
      limit: 300,
    });
    return quizFunnelRows(report, { byDevice: true });
  };

  const data = {
    meta: {
      startDate,
      endDate,
      windowKind,
      days,
      pagePath: PAGE_PATH,
      country: 'Japan',
      eventNames: QUIZ_FUNNEL_EVENT_NAMES,
      placementStatus,
    },
    rows: quizFunnelRows(summary),
    placementRows,
    peRows: quizFunnelRows(pe),
    deviceRows: await byDevice(PAGE_PATH),
    peDeviceRows: await byDevice(PE_PAGE_PATH),
  };

  const output = writeReport(".", 'ga4.quiz-funnel', data).ref;
  console.log(`[fetch-ga4-quiz-funnel] ${data.rows.length}イベント / ${startDate}〜${endDate} / ${output}`);
}

run().catch((error) => {
  console.error('[fetch-ga4-quiz-funnel] FAIL: ' + String(error?.message ?? error).slice(0, 240));
  process.exit(1);
});
