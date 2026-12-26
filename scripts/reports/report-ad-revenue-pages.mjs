#!/usr/bin/env node
/**
 * report-ad-revenue-pages.mjs — 28 日分のページ別の広告収益と訪問・読み進めを並べ、手入れするページの候補を出す（read-only・DN-1379）
 * 使い方:
 *   npm run report-ad-revenue-pages            # 常設のページと解答速報を分けて上位を表示
 *   npm run report-ad-revenue-pages -- --json
 * 取得は fetch-metrics.yml（週次）の `--dimension page --adsense --days 28`。ローカルから API は叩かない。
 * 収益の少ないページの千PV当たりは 1 クリックで大きく動くので、50PV 未満は出さない。
 * exit: 0=比べられる / 2=検査不成立（窓が揃わない・打ち切り・未取得。理由を出す）
 */
import { latestReport } from '../lib/metric-reports.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { rankRevenuePages, revenueWindowIssues } from '../lib/ad-revenue-pages.mjs';

const TAG = '[report-ad-revenue-pages]';
const revenue = latestReport(REPO_ROOT, 'ga4.adsense-page-28d')?.data ?? null;
const visits = latestReport(REPO_ROOT, 'ga4.page')?.data ?? null;
const issues = revenueWindowIssues(revenue, visits);
if (issues.length) {
  console.error(`${TAG} 比べられない（候補は出さない）: ${issues.join(' / ')}`);
  process.exit(2);
}
const result = rankRevenuePages(revenue, visits);
if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
else {
  const { startDate, endDate } = revenue.meta;
  console.log(`${TAG} ${startDate}〜${endDate} / 実検査 ${revenue.rows.length} ページ`);
  for (const [key, label] of [['evergreen', '常設のページ'], ['flash', '解答速報（試験日の前後の山）']]) {
    const t = result.total[key];
    console.log(`\n${label}: ${t.pages} ページ・${Math.round(t.revenueYen)} 円・${t.pageviews} PV`);
    for (const r of result[key].slice(0, 15)) {
      const per = r.revenuePer1000Views == null ? 'PV不足' : `千PV ${Math.round(r.revenuePer1000Views)} 円`;
      const read = r.sessions == null ? '訪問 未取得' : `訪問 ${r.sessions}・関与 ${Math.round(r.engagementRate * 100)}%・${Math.round(r.averageSessionDuration)} 秒`;
      console.log(`  ${String(Math.round(r.revenueYen)).padStart(5)} 円  ${per}  ${read}  ${r.page}`);
    }
  }
}
