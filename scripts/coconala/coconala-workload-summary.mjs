#!/usr/bin/env node
/**
 * coconala-workload-summary.mjs — 添削の作業時間・再提出・返却の遅れを、単発と月額に分けて件数だけで出す（read-only）
 * 使い方:
 *   npm run coconala-workload                       # 全期間
 *   npm run coconala-workload -- --month 2026-12    # 販売日の月
 *   npm run coconala-workload -- --json
 * 受付枠（weeklyCapacity）の見直し（DN-1413）と週次の工数の確認に使う。取引の番号・購入者・メモは出さない。
 * 分が 3 件に満たない群は中央値を出さず「実測不足」と書く（0 分や余裕ありとは読まない）。
 * exit: 0=集計した（実測不足を含む）/ 2=台帳を読めない
 */
import { readJson } from '../lib/json-io.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { summarizeWorkload, MIN_SAMPLE } from '../lib/coconala-workload.mjs';

// 同じ出品を途中で月額に作り替えたもの（それより前の受注は単発）。経緯は config/products.json の memo（DN-1235）
const MONTHLY_SINCE = { 'coconala-tensaku-4theme': '2026-11-19' };

const argv = process.argv.slice(2);
const mi = argv.indexOf('--month');
const month = mi >= 0 ? argv[mi + 1] : null;
if (month !== null && !/^\d{4}-\d{2}$/.test(month ?? '')) {
  console.error('[coconala-workload] --month は YYYY-MM');
  process.exit(2);
}
let orders;
let listings;
try {
  orders = readJson(ROOT, datasetPath('coconala.orders')).orders;
  listings = readJson(ROOT, datasetPath('config.coconala-listings')).listings;
} catch (e) {
  console.error(`[coconala-workload] 台帳を読めない: ${e.message}`);
  process.exit(2);
}
const services = orders.filter((o) => !o.serviceId.endsWith('-pdf'));
const groups = summarizeWorkload(services, {
  isMonthly: (o) => listings[o.serviceId]?.subscribable === true && o.date >= (MONTHLY_SINCE[o.serviceId] ?? ''),
  now: new Date(),
  ...(month ? { from: `${month}-01`, to: `${month}-31` } : {}),
});
if (argv.includes('--json')) console.log(JSON.stringify({ month, minSample: MIN_SAMPLE, groups }, null, 2));
else {
  console.log(`[coconala-workload] ${month ?? '全期間'}: 受注 ${orders.length} 件のうち添削・診断 ${services.length} 件を対象`);
  for (const [key, label] of [['single', '単発'], ['monthly', '月額']]) {
    const g = groups[key];
    console.log(`  ${label}: 受注 ${g.orders} 件（1本ごとの記録なし ${g.ordersWithoutWorks} 件）/ 添削 ${g.works} 本・うち再提出 ${g.resubmits} 本`);
    console.log(`    時間: 記入 ${g.minutes.recorded} 本（うち0分 ${g.minutes.zero}）・未記入 ${g.minutes.missing} 本・中央値 ${g.judged ? `${g.minutes.median} 分` : `実測不足（${MIN_SAMPLE}本から出す）`}`);
    console.log(`    返却: 期限内 ${g.returned.onTime}・遅れ ${g.returned.late}・期限の記録なし ${g.returned.dueMissing} / 未返却: 期限内 ${g.open.withinDue}・期限超過 ${g.open.overdue}・期限の記録なし ${g.open.dueMissing}`);
  }
}
