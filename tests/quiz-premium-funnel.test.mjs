import { test } from 'node:test';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { Ga4Reports } from '../scripts/lib/dataset-schemas-search.mjs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { latestReportRef, readJsonOrReport, writeReport } from '../scripts/lib/metric-reports.mjs';
import { QuizPremiumFunnel } from '../scripts/lib/dataset-schemas-analysis.mjs';
import { buildSync } from 'esbuild';
import { quizFunnelRows, renderQuizPremiumFunnelMarkdown, summarizeQuizPremiumFunnel, summarizeQuizStages } from '../scripts/lib/quiz-premium-funnel.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';


async function loadClientContract() {
  const source = readFileSync(join(ROOT, 'src/lib/quiz/funnel.ts'), 'utf8');
  const js = buildSync({
    stdin: { contents: source, loader: 'ts' },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
  }).outputFiles[0].text;
  return import('data:text/javascript,' + encodeURIComponent(js));
}

test('イベント契約は exam / placement / mode の列挙値だけを送る', async () => {
  const { buildQuizFunnelEvent, QUIZ_FUNNEL_EVENTS } = await loadClientContract();
  assert.deepEqual(QUIZ_FUNNEL_EVENTS, [
    'quiz_start', 'quiz_complete', 'review_start', 'premium_view',
    'premium_intent', 'email_interest', 'line_interest', 'note_cta_click',
    'quiz_second_complete', 'written_guide_click', 'quiz_first_answer',
  ]);
  const { QUIZ_FUNNEL_EVENT_NAMES } = await import('../scripts/lib/quiz-premium-funnel.mjs');
  assert.deepEqual(QUIZ_FUNNEL_EVENT_NAMES, [...QUIZ_FUNNEL_EVENTS], '送る側と集める側のイベント名が同じ');
  const payload = buildQuizFunnelEvent('premium_intent', {
    exam: 'civil-1', placement: 'quiz_result', mode: 'random',
  });
  assert.deepEqual(Object.keys(payload.params).sort(), ['cta_placement', 'exam', 'mode', 'placement']);
  assert.equal(JSON.stringify(payload).includes('email'), false, '個人情報フィールドを持たない');
});

test('メニューのPremium案内は初回問題前に出さない', async () => {
  const { shouldShowMenuPremium } = await loadClientContract();
  assert.equal(shouldShowMenuPremium(0, 0), false);
  assert.equal(shouldShowMenuPremium(1, 2), false);
  assert.equal(shouldShowMenuPremium(2, 0), true);
  assert.equal(shouldShowMenuPremium(0, 3), true);
});

const snapshot = (quizUsers, viewUsers, intentUsers) => ({
  meta: { startDate: '2026-09-01', endDate: '2026-09-28', pagePath: '/tools/kakomon-quiz' },
  rows: [
    { eventName: 'quiz_start', totalUsers: quizUsers, eventCount: quizUsers + 10 },
    { eventName: 'premium_view', totalUsers: viewUsers, eventCount: viewUsers + 5 },
    { eventName: 'premium_intent', totalUsers: intentUsers, eventCount: intentUsers },
  ],
});

test('成功条件は100利用者・閲覧比5%以上・購入意向10人をすべて要求する', () => {
  assert.equal(summarizeQuizPremiumFunnel(snapshot(99, 100, 10)).status, 'collecting');
  assert.equal(summarizeQuizPremiumFunnel(snapshot(100, 200, 9)).status, 'collecting');
  assert.equal(summarizeQuizPremiumFunnel(snapshot(100, 200, 10)).status, 'ready');
});

test('技術士一次の演習は別に数え、合否の判定に混ぜない。記録が無い版は未取得とする', () => {
  const base = snapshot(99, 200, 10);
  assert.equal(summarizeQuizPremiumFunnel(base).peFirstStage, null);
  const result = summarizeQuizPremiumFunnel({ ...base, peRows: [
    { eventName: 'quiz_start', totalUsers: 40, eventCount: 60 },
    { eventName: 'quiz_second_complete', totalUsers: 7, eventCount: 7 },
  ] });
  assert.deepEqual(result.peFirstStage, { quizUsers: 40, secondCompleteUsers: 7, writtenGuideUsers: 0 });
  assert.equal(result.status, 'collecting');
});

test('未取得は0件でなくnot_measuredとして扱う', () => {
  const summary = summarizeQuizPremiumFunnel(null);
  assert.equal(summary.measured, false);
  assert.equal(summary.status, 'not_measured');
  assert.equal(summary.metrics, null);
});

test('Phase 0表示は共有エンジン全体でなくpremiumPilot設定へ限定する', () => {
  const client = readFileSync(join(ROOT, 'src/app/tools/kakomon-quiz/KakomonQuizClient.tsx'), 'utf8');
  assert.match(client, /premiumPilot\?: boolean/);
  assert.match(client, /premiumPilot: true/);
  assert.match(client, /config\.premiumPilot && shouldShowMenuPremium/);
  assert.match(client, /config\.premiumPilot && \(/);
});

test('定期計測workflowが取得と判定を連続実行する', () => {
  const workflow = readFileSync(join(ROOT, '.github/workflows/fetch-metrics.yml'), 'utf8');
  const fetchIndex = workflow.indexOf('node scripts/search/fetch-ga4-quiz-funnel.mjs');
  const reportIndex = workflow.indexOf('node scripts/reports/report-quiz-premium-funnel.mjs');
  assert.ok(fetchIndex >= 0, 'GA4取得がworkflowにない');
  assert.ok(reportIndex > fetchIndex, '判定は取得後に実行する');
});

test('段の人数: 行が無いとき、0人・計測前の版・取得していないを分ける', () => {
  const of = (rows, startDate, endDate, event) => summarizeQuizStages(rows, { startDate, endDate }).find((s) => s.event === event);
  const rows = [{ eventName: 'quiz_start', totalUsers: 2, eventCount: 2 }];
  assert.equal(of(rows, '2026-11-27', '2026-12-24', 'quiz_start').users, 2);
  assert.deepEqual([of(rows, '2026-11-27', '2026-12-24', 'quiz_complete').users, of(rows, '2026-11-27', '2026-12-24', 'quiz_complete').reason], [0, null]);
  assert.deepEqual([of(rows, '2026-11-27', '2026-12-24', 'quiz_first_answer').users, of(rows, '2026-11-27', '2026-12-24', 'quiz_first_answer').reason], [null, 'この期間は送っていない版']);
  assert.equal(of(rows, '2026-12-20', '2027-01-16', 'quiz_first_answer').users, null);
  assert.equal(of(rows, '2026-12-27', '2027-01-23', 'quiz_first_answer').users, 0);
  assert.equal(of(undefined, '2026-11-27', '2026-12-24', 'quiz_start').reason, '取得していない');
  const md = renderQuizPremiumFunnelMarkdown(summarizeQuizPremiumFunnel(snapshot(2, 0, 0)));
  assert.match(md, /## 1級土木[\s\S]*## 技術士一次/);
  assert.match(md, /\| 開始 \| — \| 取得していない \|/, '一次の行が無い記録を0人にしない');
});

test('商品が無い技術士一次の案内表示は、行が無くても有っても「対象外」で 0 人にしない', () => {
  const window = { startDate: '2026-11-27', endDate: '2026-12-24' };
  for (const rows of [[], undefined, [{ eventName: 'premium_view', totalUsers: 3, eventCount: 3 }]]) {
    const view = summarizeQuizStages(rows, window, 'peFirstStage')[0];
    assert.deepEqual([view.users, view.state], [null, 'not_applicable']);
  }
  assert.deepEqual([summarizeQuizStages([], window)[0].users, summarizeQuizStages([], window)[0].state], [0, 'counted']);
  assert.equal(summarizeQuizStages(undefined, window)[0].state, 'missing');
});

test('API の応答 → 行 → 保存 → 読み戻しで、行と集計（端末別を含む）が一致する', () => {
  const api = (values) => ({ rows: values.map(([dims, count, users]) => ({ dimensionValues: dims.map((value) => ({ value })), metricValues: [{ value: String(count) }, { value: String(users) }] })) });
  const data = {
    meta: { startDate: '2027-01-01', endDate: '2027-01-28', pagePath: '/tools/kakomon-quiz' },
    rows: quizFunnelRows(api([[['quiz_start'], 9, 5], [['premium_view'], 2, 2]])),
    peRows: quizFunnelRows(api([[['quiz_start'], 4, 3]])),
    deviceRows: quizFunnelRows(api([[['quiz_start', 'mobile'], 6, 3], [['quiz_start', 'desktop'], 3, 2]]), { byDevice: true }),
    peDeviceRows: quizFunnelRows(api([[['quiz_start', 'mobile'], 4, 3]]), { byDevice: true }),
  };
  assert.deepEqual(data.rows[0], { eventName: 'quiz_start', eventCount: 9, totalUsers: 5 });
  const root = mkdtempSync(join(tmpdir(), 'quiz-funnel-'));
  try {
    writeReport(root, 'ga4.quiz-funnel', data);
    const restored = readJsonOrReport(root, latestReportRef(root, 'ga4.quiz-funnel'));
    for (const key of ['rows', 'peRows', 'deviceRows', 'peDeviceRows']) assert.deepEqual(restored[key], data[key], key);
    // 書き手が足した項目を型が知らないと、CI の書き戻しで週次の計測が丸ごと記録に入らない（2026-12-29 に発覚）
    const unknown = Ga4Reports.shape.reports.safeParse({ 'quiz-funnel': restored }).error?.issues.filter((i) => i.code === 'unrecognized_keys') ?? [];
    assert.deepEqual(unknown, []);
    const summary = summarizeQuizPremiumFunnel(restored);
    assert.deepEqual(summary, summarizeQuizPremiumFunnel(data));
    assert.equal(summary.deviceStages.civil1.mobile.find((s) => s.event === 'quiz_start').users, 3);
    assert.equal(summary.deviceStages.civil1.tablet.find((s) => s.event === 'quiz_start').users, 0);
    assert.equal(QuizPremiumFunnel.safeParse(JSON.parse(JSON.stringify({ schemaVersion: 1, ...summary }))).success, true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('端末別の行を取っていない古い記録は null（0 人と読まない）', () => {
  const summary = summarizeQuizPremiumFunnel(snapshot(2, 0, 0));
  assert.deepEqual(summary.deviceStages, { civil1: null, peFirstStage: null });
  assert.match(renderQuizPremiumFunnelMarkdown(summary), /端末別の行は取得していません/);
});
