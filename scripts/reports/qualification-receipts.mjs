#!/usr/bin/env node
/**
 * qualification-receipts.mjs — 資格ごとに、学習の行動・チャネル別の受取・パックと単品の内訳を 1 枚に並べる（DN-1439・月次レビュー）。
 * 受取は管理画面のトップと同じ組み立て（net-receipts）、商品別は product-sales の台帳、学習の行動は business-review と同じ値を読む。
 * 欠測は「未計測」と出し、0 と区別する。資格別の和が月の受取額と合わなければ exit 1。
 *
 *   npm run qualification-receipts                      前月（前々月と並べる）
 *   npm run qualification-receipts -- --month 2026-11 [--json]
 */
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { readDataset, readDatasetIf } from '../lib/dataset-io.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { readJson } from '../lib/json-io.mjs';
import { jst, buildReport } from '../lib/business-direction.mjs';
import { previousMonth } from '../lib/site-to-sales.mjs';
import { loadLineupConfig } from '../lib/product-lineup.mjs';
import { loadMonthReceipts } from '../lib/net-receipts-ledger.mjs';
import { monthEnd } from '../lib/net-receipts.mjs';
import { coconalaDelivery, qualificationReceipts, RECEIPT_CHANNELS } from '../lib/qualification-receipts.mjs';

const flags = parseCliArgs({ month: { type: 'string' }, json: { type: 'boolean' } });
const month = flags.month ?? previousMonth(jst());
const lineup = loadLineupConfig(REPO_ROOT);
const products = readDataset(REPO_ROOT, 'config.products').products;
const orders = readDatasetIf(REPO_ROOT, 'coconala.orders')?.orders ?? [];
const LEARNING = ['organicUsers', 'practiceToExamClicks', 'answerReveals', 'quizStarts', 'quizCompletions', 'noteCtaClicks', 'notePv'];
const FINANCE = ['adsenseRevenue', 'a8ConfirmedYen', 'costYen'];

function monthView(m) {
  const receipts = qualificationReceipts({ ledger: readJson(REPO_ROOT, datasetPath('business.product-sales', { month: m })), receipts: loadMonthReceipts(REPO_ROOT, m), lineup, products });
  const report = buildReport(REPO_ROOT, { startDate: `${m}-01`, endDate: monthEnd(m) });
  const cell = (q, metric) => { const c = report.cells.find((x) => x.qualification === q && x.metric === metric); return { value: c?.value ?? null, coverage: c?.coverage ?? 'missing' }; };
  const ids = ['all', ...report.strategy.qualifications.map((q) => q.id)];
  return {
    ...receipts,
    learning: Object.fromEntries(ids.map((id) => [id, Object.fromEntries(LEARNING.map((k) => [k, cell(id, k)]))])),
    finance: Object.fromEntries(FINANCE.map((k) => [k, cell('all', k)])),
    metricLabels: Object.fromEntries(report.strategy.metrics.map((x) => [x.id, x.label])),
    delivery: coconalaDelivery(orders, m),
  };
}

let views;
try {
  views = [previousMonth(`${month}-01`), month].map(monthView);
} catch (e) {
  console.error(`[qualification-receipts] 検査不成立: ${e.message}`);
  process.exit(2);
}

const labels = { multiple: '複数資格', unclassified: '未帰属', all: '全体', ...Object.fromEntries(lineup.qualifications.map((q) => [q.id, q.label])) };
const STATUS = { final: '確定', 'to-date': '途中', estimate: '推計', missing: '未計測' };
const TIERS = { pack: 'パック', magazine: 'マガジン', single: '単品', membership: '会員' };
const CHANNELS = { note: 'note', kdp: 'KDP', coconala: 'ココナラ' };
const yen = (n) => (n == null ? '未計測' : `¥${n.toLocaleString('ja-JP')}`);
const learn = (c) => (c.coverage === 'not-applicable' ? '対象外' : c.value == null ? '未計測' : `${c.value.toLocaleString('ja-JP')}${c.coverage === 'complete' ? '' : '（一部）'}`);

if (flags.json) process.stdout.write(`${JSON.stringify(views, null, 2)}\n`);
else for (const v of views) {
  console.log(`\n## ${v.month}\n\n受取（手取り）: ${v.checks.map((c) => `${CHANNELS[c.channel]} ${yen(c.receipts)}（${STATUS[c.status] ?? c.status}・資格別の和との差 ${yen(c.diff)}）`).join(' / ')}`);
  for (const r of v.rows) {
    const mix = Object.entries(r.tiers).map(([t, x]) => `${TIERS[t] ?? t} ${x.count} 件 ${yen(x.grossYen)}`).join('・');
    console.log(`- ${labels[r.id] ?? r.id}: 計 ${yen(r.total)}（${RECEIPT_CHANNELS.map((c) => `${CHANNELS[c]} ${yen(r.net[c])}`).join('・')}）${mix ? `\n  note の内訳（販売額）: ${mix}` : ''}`);
  }
  console.log(`未帰属の商品: ${v.unattributed.length} 件${v.unattributed.map((u) => ` ${u.productId}`).join('')}`);
  console.log(`資格に分けないもの: 承認済み報酬 ${yen(v.affiliateApprovedYen)}${v.affiliatePartial.length ? `（${v.affiliatePartial.join('・')} は一部だけ計測）` : ''} / 広告 ${yen(v.finance.adsenseRevenue.value)} / 固定費 ${yen(v.finance.costYen.value)}`);
  console.log(`ココナラの受注 ${v.delivery.orders} 件・未納品 ${v.delivery.undelivered}・返信期限より後の納品 ${v.delivery.late}（受取はクローズ日で計上するので受注の月とずれる）`);
  console.log('学習の行動（重点資格）:');
  for (const [id, m] of Object.entries(v.learning)) console.log(`- ${labels[id] ?? id}: ${LEARNING.map((k) => `${v.metricLabels[k]} ${learn(m[k])}`).join('・')}`);
}
const broken = views.flatMap((v) => v.checks.filter((c) => c.diff).map((c) => `${v.month} ${CHANNELS[c.channel]} 差 ${yen(c.diff)}`));
if (broken.length) { console.error(`[qualification-receipts] 資格別の和が月の受取額と合わない: ${broken.join(' / ')}。商品別の台帳が古いときは npm run product-sales -- --month YYYY-MM で作り直す`); process.exitCode = 1; }
