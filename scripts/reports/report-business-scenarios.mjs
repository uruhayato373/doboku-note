#!/usr/bin/env node
/**
 * report-business-scenarios.mjs — 添削の週別の受注余力と 1 時間当たりの残額、制作費を回収する件数、研修向け提供の回収件数、
 * 実務・試験期・通常期の 3 候補の回収件数を試算する。
 * 数字は入力した仮定で、実績ではない。出品枠・価格は変えない（書き込みなし）。
 *
 *   npm run report-business-scenarios                       # 設定の仮定で出す
 *   npm run report-business-scenarios -- --input <json>     # 実測に置き換えた手元の JSON（個別の売上は Git に入れない）
 *   npm run report-business-scenarios -- --measured [--out <dir>]    # 広告・販売台帳の実測で 3 候補を試算し、<dir>（既定 .tmp/ad-revenue）へ書く
 *   npm run report-business-scenarios -- --brief [--out <dir>]       # 研修向けの説明資料（非公開）を <dir> へ書く
 * exit: 0 / 2 = 1 件も計算できない
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { allocationRows, breakEven, hourlyRemainder, measuredUnits, provision, simulateCapacity } from '../lib/business-scenarios.mjs';
import { buildReport, reviewPeriod } from '../lib/business-direction.mjs';
import { readDataset, readDatasetIf } from '../lib/dataset-io.mjs';
import { listReports } from '../lib/metric-reports.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const args = parseCliArgs({ input: { type: 'string' }, measured: { type: 'boolean' }, brief: { type: 'boolean' }, out: { type: 'string' } });
const input = JSON.parse(readFileSync(args.input ? resolve(args.input) : resolve(REPO_ROOT, datasetPath('config.business-scenarios')), 'utf8'));
const yen = (n) => `${Math.round(n).toLocaleString('ja-JP')}円`;
let computed = 0;
const outDir = args.out ? resolve(args.out) : join(REPO_ROOT, '.tmp/ad-revenue');
const write = (name, lines) => {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, name), `${lines.join('\n')}\n`);
  console.log(`[report-business-scenarios] ${join(outDir, name)} を書き出し`);
};

const unitLabel = { 'ad-1000pv': '1,000PV', 'note-sale': '販売1件' };
const allocationLines = (rows) => rows.map((r) => {
  const need = r.result.status === 'ok' ? `${r.result.units} × ${unitLabel[r.unit]}` : { unattributable: '帰属不能', 'no-profit': '回収できない', missing: '未算出（欠測）' }[r.result.status];
  return `| ${r.period} ${r.candidate} | 受取 ${r.receivedPerUnit === null ? '—' : yen(r.receivedPerUnit)}/${unitLabel[r.unit]}・直接費 ${yen(r.fixedYen)}・実働 ${r.hours}h・機会費用 ${yen(r.opportunityYen)}・既刊減 ${r.lostPerUnit === 0 ? '0' : yen(r.lostPerUnit)} | ${need}（${r.source}） |`;
});
const allocationTable = (rows) => ['| 期・候補 | 内訳 | 回収に要る追加の数 |', '|---|---|---|', ...allocationLines(rows)];

if (args.measured) {
  const revenue = listReports(REPO_ROOT, 'ga4.adsense-page-28d')[0]?.data ?? null;
  const calendar = readDataset(REPO_ROOT, 'config.exam-calendar');
  const priority = readDataset(REPO_ROOT, 'config.business-direction').qualifications.map((q) => q.id);
  const examDates = priority.flatMap((id) => ['first', 'second', 'written'].map((e) => calendar.exams[id]?.events?.[e]?.date).filter(Boolean));
  const year = new Date().getUTCFullYear();
  const ledgers = Array.from({ length: 12 }, (_, i) => readDatasetIf(REPO_ROOT, 'business.product-sales', { values: { month: `${year}-${String(i + 1).padStart(2, '0')}` } })).filter(Boolean);
  const units = measuredUnits({ adRows: revenue?.rows ?? null, adWindow: revenue?.meta ?? null, ledgers, keepRate: readDataset(REPO_ROOT, 'config.channel-strategy').fees.note.keepRate, examDates });
  const referrals = listReports(REPO_ROOT, 'ga4.product-referrals')[0]?.data.rows.filter((r) => r.destination === 'note') ?? null;
  const sum = (name) => (referrals ? referrals.filter((r) => r.eventName === name).reduce((s, r) => s + r.eventCount, 0) : '未取得');
  const review = buildReport(REPO_ROOT, reviewPeriod('monthly'));
  const receipts = review.cells.filter((c) => (c.metric?.id ?? c.metric) === 'netReceipts');
  const rows = allocationRows(input.allocation, units);
  write('allocation.md', ['# 時間の配分の試算（実測の受取・仮定の工数。予測で、実績ではない）', '',
    `出所: 広告のページ別収益（report-ad-revenue-pages と同じ取得）・販売台帳（product-sales）・商品への送客（note の表示 ${sum('product_impression')}・クリック ${sum('product_click')}）・月次の受取（business-review の netReceipts: 計測 ${receipts.filter((c) => c.value != null).length}/${receipts.length} セル）`, '',
    ...allocationTable(rows)]);
  process.exit(rows.some((r) => r.result.status === 'ok') ? 0 : 2);
}

console.log(`${input.basis}\n`);
console.log('## 添削の受注余力（分）');
for (const scenario of input.capacity.scenarios) {
  const result = simulateCapacity({ ...input.capacity.common, ...scenario });
  console.log(`\n### ${scenario.name}`);
  if (result.status !== 'ok') { console.log(`未算出: ${result.missing?.join('・') ?? result.reason} が無い`); continue; }
  computed += 1;
  for (const r of result.rows) console.log(`${r.week}週目: 必要 ${r.demand} / 枠 ${r.capacity}・翌週へ ${r.carry}・この週に受けられる新規 ${r.acceptable ?? '—'} 件${r.over ? '  ← 枠不足' : ''}`);
}
console.log('\n## 添削の1時間当たりの残額（価格は商品の正本、手数料はチャネル方針の台帳）');
const products = readDataset(REPO_ROOT, 'config.products').products;
const keepRate = readDataset(REPO_ROOT, 'config.channel-strategy').fees.coconala.keepRate;
for (const item of input.perHour ?? []) {
  const priceYen = products.find((p) => p.id === item.productId)?.catalog.priceYen ?? null;
  const result = hourlyRemainder({ priceYen, keepRate, variableYen: item.variableYen, minutes: item.minutes });
  if (result.status !== 'ok') { console.log(`${item.name}: 未算出（${result.missing.join('・')} が無い）`); continue; }
  computed += 1;
  console.log(`${item.name}: 受取 ${yen(result.receivedYen)} − 変動費 ${yen(item.variableYen)}・作業 ${item.minutes} 分（${item.source}） → 1時間当たり ${yen(result.perHourYen)}`);
}
console.log('\n## 制作費の回収に要る件数');
for (const item of input.investment) {
  const result = breakEven(item);
  if (result.status === 'missing') { console.log(`${item.name}: 未算出（${result.missing.join('・')} が無い）`); continue; }
  computed += 1;
  if (result.status === 'no-profit') console.log(`${item.name}: 1件あたり ${yen(result.margin)}。何件売れても回収できない`);
  else console.log(`${item.name}: 投資 ${yen(result.investment)}・1件あたり ${yen(result.margin)} → ${result.units} 件`);
}
console.log('\n## 学校・社内研修向けの提供（1年分・仮定）');
const { conditions, sensitivity, hourlyYen } = input.provision ?? { conditions: [], sensitivity: {} };
const describe = (r) => r.status === 'missing' ? `未算出（${r.missing.join('・')} が無い）`
  : r.status === 'no-profit' ? `1件あたり ${yen(r.margin)}。何件でも回収できない`
    : `1件あたり ${yen(r.margin)} → ${r.contracts} 件`;
for (const condition of conditions) {
  const base = provision({ hourlyYen, ...condition });
  if (base.status !== 'missing') computed += 1;
  console.log(`\n### ${condition.name}\n${condition.terms}`);
  console.log(`基準（${condition.people}人・更新${condition.updatesPerYear}回・1人${condition.inquiryMinutesPerPerson}分）: ${describe(base)}`);
  for (const people of sensitivity.people) for (const updatesPerYear of sensitivity.updatesPerYear) for (const inquiryMinutesPerPerson of sensitivity.inquiryMinutesPerPerson) {
    console.log(`- ${people}人・更新${updatesPerYear}回・問い合わせ1人${inquiryMinutesPerPerson}分: ${describe(provision({ hourlyYen, ...condition, people, updatesPerYear, inquiryMinutesPerPerson }))}`);
  }
}
if (input.allocation) {
  console.log('\n## 実務・試験期・通常期の3候補（仮定。実測は --measured）\n');
  console.log(allocationTable(allocationRows(input.allocation, null)).join('\n'));
}
if (args.brief && input.provision) {
  const { adoption } = input.provision;
  write('provision-brief.md', ['# 学校・社内研修向けの提供条件（非公開の説明資料・すべて仮定）', '',
    ...input.provision.conditions.flatMap((c) => [`## ${c.name}`, '', c.terms, '',
      `想定 ${c.people} 人・更新 年${c.updatesPerYear}回・問い合わせ 1人${c.inquiryMinutesPerPerson}分: ${describe(provision({ hourlyYen: input.provision.hourlyYen, ...c }))}`, '']),
    '## 含むもの・含まないもの', '', '- 含む: 権利を確かめた教材の利用と、条件に書いた回数の更新・問い合わせ', '- 含まない: 権利が不明な素材・答案の添削・再配布', '',
    `## 扱い（${adoption.status}）`, '', `- 採る条件: ${adoption.adoptIf}`, `- 見送る理由: ${adoption.declineReason}`]);
}
if (!computed) { console.error('[report-business-scenarios] 計算できた例が無い'); process.exit(2); }
