#!/usr/bin/env node
/**
 * coconala-needs-summary.mjs — 納品文で聞いたニーズの質問の回答を、件数と数値だけで出す（月次レビュー用・read-only）
 * 使い方:
 *   node scripts/coconala/coconala-needs-summary.mjs                       # 全期間
 *   node scripts/coconala/coconala-needs-summary.mjs --month 2026-12       # 質問した月
 *   node scripts/coconala/coconala-needs-summary.mjs --json
 * 出力に購入者の文面・ID は出さない。asked が 0 のときは「聞いていない」であって「需要なし」ではない。
 * exit: 0=集計した（0 件でも）/ 2=orders.json を読めない
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { summarizeNeeds } from '../lib/coconala-needs.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const argv = process.argv.slice(2);
const mi = argv.indexOf('--month');
const month = mi >= 0 ? argv[mi + 1] : null;
if (month !== null && !/^\d{4}-\d{2}$/.test(month ?? '')) {
  console.error('[coconala-needs] --month は YYYY-MM');
  process.exit(2);
}
let orders;
try {
  orders = JSON.parse(readFileSync(join(ROOT, datasetPath('coconala.orders')), 'utf8')).orders;
} catch (e) {
  console.error(`[coconala-needs] orders.json を読めない: ${e.message}`);
  process.exit(2);
}
const s = summarizeNeeds(orders, month ? { from: `${month}-01`, to: `${month}-31` } : {});
if (argv.includes('--json')) {
  console.log(JSON.stringify({ month, ...s }, null, 2));
} else {
  console.log(`[coconala-needs] ${month ?? '全期間'}: 質問 ${s.asked} 件 / 回答 ${s.answered} 件 / 未回答 ${s.unanswered} 件${s.judged ? '' : '（聞いていない期間。需要なしとは読まない）'}`);
  console.log(`  使ってみたいか: はい ${s.interest.yes} / 検討 ${s.interest.maybe} / いいえ ${s.interest.no} / 記載なし ${s.interest.unspecified}`);
  console.log(`  月あたりの希望本数: ${s.perMonth.n} 件 中央値 ${s.perMonth.median ?? '-'}`);
  console.log(`  続けやすい料金（円）: ${s.acceptablePriceYen.n} 件 中央値 ${s.acceptablePriceYen.median ?? '-'}（${s.acceptablePriceYen.min ?? '-'}〜${s.acceptablePriceYen.max ?? '-'}）`);
}
