#!/usr/bin/env node
/**
 * report-note-body-experiment.mjs — EXP-081（本文中の note 案内の新カード／文字の A/B）の案ごとの表示・クリック・クリック率。
 * 入力は最新の GA4 レポート cta-clicks-by-label（fetch-ga4-cta-clicks --by-label・週次）。書き込みはしない。
 * 案ごとに 1,000 表示に届くまでは途中経過として読む（data/business/experiments.json の EXP-081）。
 *
 * Usage: npm run report-note-body-experiment [-- --json]
 * exit: 0 / 2 = まだ行が無い（未デプロイ・未取得）
 */
import { listReports } from '../lib/metric-reports.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { judgeNoteBodyExperiment } from '../lib/note-body-verdict.mjs';
import { summarizeNoteBodyExperiment } from '../lib/note-body-experiment-report.mjs';

const args = parseCliArgs({ json: { type: 'boolean' } });
const latest = listReports(ROOT, 'ga4.cta-clicks-by-label', { windowKind: 'days' })[0] ?? listReports(ROOT, 'ga4.cta-clicks-by-label')[0];
const summary = latest ? summarizeNoteBodyExperiment(latest.data.rows) : null;
if (!summary?.arms.some((a) => a.impressions > 0)) {
  console.error('[report-note-body-experiment] EXP-081 の行がまだ無い（本番デプロイの後、週次の fetch-metrics の --by-label が取る）');
  process.exit(2);
}
const verdict = judgeNoteBodyExperiment(summary, latest.data.meta);
if (args.json) {
  console.log(JSON.stringify({ source: latest.ref, window: { startDate: latest.data.meta.startDate, endDate: latest.data.meta.endDate }, ...summary, verdict }, null, 2));
} else {
  console.log(`EXP-081 ${latest.data.meta.startDate}〜${latest.data.meta.endDate}（${latest.ref}）`);
  for (const a of summary.arms) console.log(`  ${a.variant}: 表示 ${a.impressions}・クリック ${a.clicks}・率 ${a.ctr === null ? '—' : `${(a.ctr * 100).toFixed(2)}%`}`);
  for (const r of summary.reading) console.log(`    ${r.variant}: 本文末到達 ${r.ends}/${r.views}（${r.endRate === null ? '—' : (r.endRate * 100).toFixed(2) + '%'}）`);
  for (const p of summary.byPlacement) console.log(`    ${p.placement} ${p.variant}: ${p.clicks}/${p.impressions}`);
  console.log(`  判定: ${verdict.verdict === 'adopt' ? '採用の目安を満たす' : '保留'}（率の比 ${verdict.ctrRatio?.toFixed(2) ?? '—'}・本文末到達の低下 ${verdict.endDropPt?.toFixed(1) ?? '—'}pt）`);
  for (const r of verdict.reasons) console.log(`    - ${r}`);
  console.log('  端末別はこのレポートの元データに無い（event_label と device を同時に取る収集が要る）');
}
