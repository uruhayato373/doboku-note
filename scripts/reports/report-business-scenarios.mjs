#!/usr/bin/env node
/**
 * report-business-scenarios.mjs — 添削の週別の受注余力、制作費を回収する件数、研修向け提供の回収件数を試算する。
 * 数字は入力した仮定で、実績ではない。出品枠・価格は変えない（書き込みなし）。
 *
 *   npm run report-business-scenarios                       # 設定の仮定で出す
 *   npm run report-business-scenarios -- --input <json>     # 実測に置き換えた手元の JSON（個別の売上は Git に入れない）
 * exit: 0 / 2 = 1 件も計算できない
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { breakEven, provision, simulateCapacity } from '../lib/business-scenarios.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const args = parseCliArgs({ input: { type: 'string' } });
const input = JSON.parse(readFileSync(args.input ? resolve(args.input) : resolve(REPO_ROOT, datasetPath('config.business-scenarios')), 'utf8'));
const yen = (n) => `${Math.round(n).toLocaleString('ja-JP')}円`;
let computed = 0;

console.log(`${input.basis}\n`);
console.log('## 添削の受注余力（分）');
for (const scenario of input.capacity.scenarios) {
  const result = simulateCapacity({ ...input.capacity.common, ...scenario });
  console.log(`\n### ${scenario.name}`);
  if (result.status !== 'ok') { console.log(`未算出: ${result.missing?.join('・') ?? result.reason} が無い`); continue; }
  computed += 1;
  for (const r of result.rows) console.log(`${r.week}週目: 必要 ${r.demand} / 枠 ${r.capacity}・翌週へ ${r.carry}・この週に受けられる新規 ${r.acceptable ?? '—'} 件${r.over ? '  ← 枠不足' : ''}`);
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
if (!computed) { console.error('[report-business-scenarios] 計算できた例が無い'); process.exit(2); }
