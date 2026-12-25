#!/usr/bin/env node
/**
 * compare-note-sales.mjs — note の販売を 2 つの期間・商品の形式（単品・年度セット・全年度・パック）で並べ、
 * 同じ期間に重なった価格・題名・説明・収録の変更と、単独の効果と読めるかを一緒に出す。書き込みはしない。
 *
 * 前後比較:
 *   npm run compare-note-sales -- --pre 2026-11-24..2026-12-21 --post 2026-12-23..2027-01-19 --qualification pe-construction --product pe-construction-geotechnical-pack --changed description:2026-12-22
 * 試験までの週数と前年同期:
 *   npm run compare-note-sales -- --weeks 11 --exam-date 2027-07-19 --prior-exam-date 2026-07-20 --qualification pe-construction,pe-comprehensive
 * 確定していない月にかかる期間は「途中」と出す（0 件と読まない）。過去の版の読み込みは lib/product-change-history.mjs。
 *
 * exit: 0 出力した / 2 検査不成立（入力の誤り・台帳が読めない）
 */
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { classifySale, joinSaleProduct, loadLineupConfig } from '../lib/product-lineup.mjs';
import { canonicalizeProductId } from '../lib/sales-normalize.mjs';
import { qualificationKey } from '../lib/sales-by-qualification.mjs';
import { FORM_LABELS, priorYearWindow, saleForm, salesByForm, salesByWeeksToExam } from '../lib/sales-window.mjs';
import { changeLabel, concurrentChanges } from '../lib/product-change-log.mjs';
import { loadChangeLog } from '../lib/product-change-history.mjs';

const f = parseCliArgs({
  pre: { type: 'string' }, post: { type: 'string' }, qualification: { type: 'string' }, product: { type: 'string' }, changed: { type: 'string' },
  weeks: { type: 'string' }, 'exam-date': { type: 'string' }, 'prior-exam-date': { type: 'string' }, json: { type: 'boolean' },
});
const stop = (message) => { console.error(`[compare-note-sales] 検査不成立: ${message}`); process.exit(2); };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const range = (name) => {
  const [startDate, endDate] = String(f[name] ?? '').split('..');
  if (!DAY.test(startDate) || !DAY.test(endDate ?? '') || startDate > endDate) stop(`--${name} は YYYY-MM-DD..YYYY-MM-DD で指定する`);
  return { startDate, endDate };
};

const { sales, months } = readDataset(REPO_ROOT, 'note.sales');
if (!sales?.length) stop('note の販売台帳が 0 行');
const products = readDataset(REPO_ROOT, 'config.products').products;
const lineup = loadLineupConfig(REPO_ROOT);
const byId = new Map(products.map((p) => [p.id, p]));
const quals = f.qualification ? f.qualification.split(',') : null;
const unknown = quals?.filter((q) => !lineup.qualifications.some((x) => x.id === q)) ?? [];
if (unknown.length) stop(`資格の id が無い: ${unknown.join(', ')}（${lineup.qualifications.map((x) => x.id).join(' / ')}）`);
if (f.product && !byId.has(f.product)) stop(`商品の id が無い: ${f.product}`);

const include = (s) => !quals || quals.includes(qualificationKey(classifySale(lineup, s.productId)));
const formOf = (s) => saleForm(s, byId.get(joinSaleProduct(lineup, s.productId)?.id));
const ledgerFrom = sales.reduce((a, s) => (s.date < a ? s.date : a), sales[0].date);
const yen = (n) => `¥${n.toLocaleString('ja-JP')}`;
const line = (label, r) => `- ${label} ${r.window.startDate}〜${r.window.endDate}（${r.days}日・${r.complete ? '確定' : `途中: ${r.unsettled.join('・')} が未確定`}）: 計 ${r.total.count} 件 ${yen(r.total.amountYen)}${Object.entries(r.forms).map(([k, v]) => ` / ${FORM_LABELS[k]} ${v.count} 件 ${yen(v.amountYen)}`).join('')}`;

const out = {};
if (f.weeks) {
  const weeks = Number(f.weeks);
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) stop('--weeks は 1〜52 の整数');
  if (!DAY.test(f.examDate ?? '') || !DAY.test(f.priorExamDate ?? '')) stop('--exam-date と --prior-exam-date を YYYY-MM-DD で指定する');
  const run = (examDate) => salesByWeeksToExam({ sales, months, examDate, weeks, include, formOf, ledgerFrom, today: todayJst() });
  out.weeks = { ledgerFrom, current: run(f.examDate), prior: run(f.priorExamDate) };
} else {
  const windows = { pre: range('pre'), post: range('post') };
  const summarize = (window, extra = () => true) => salesByForm({ sales, months, window, include: (s) => include(s) && extra(s), formOf });
  const isTarget = (s) => canonicalizeProductId(s.productId) === canonicalizeProductId(f.product);
  out.pre = summarize(windows.pre);
  out.post = summarize(windows.post);
  if (f.product) out.product = { id: f.product, pre: summarize(windows.pre, isTarget), post: summarize(windows.post, isTarget) };
  const prior = priorYearWindow(windows.post, ledgerFrom);
  out.priorYear = prior.window ? { ...prior, sales: summarize(prior.window), currentSales: summarize(prior.current) } : prior;
  const inQual = (c) => { const p = byId.get(c.productId); return p ? !quals || quals.includes(p.qualification) : false; };
  const [kinds, day] = String(f.changed ?? '').split(':');
  if (f.changed && !DAY.test(day ?? '')) stop('--changed は 種類[+種類]:YYYY-MM-DD（種類は price・title・description・members）');
  let log;
  try { log = loadChangeLog(REPO_ROOT); } catch (e) { stop(`公開状態の過去の版を読めない（${e.message.split('\n')[0]}）`); }
  if (log.unreadable) console.error(`[compare-note-sales] 読めない版 ${log.unreadable} 件（変更の一覧に抜けがある）`);
  out.changes = concurrentChanges({
    log, windows, intended: f.changed ? { kinds: kinds.split('+'), day } : null,
    targets: f.product ? (c) => c.productId === f.product : inQual,
    controls: f.product ? inQual : undefined,
  });
  out.versions = log.versions;
}

if (f.json) {
  // 書き終わる前に exit すると、パイプの先で JSON が途中で切れる
  await new Promise((done) => { process.stdout.write(`${JSON.stringify(out, null, 2)}\n`, done); });
  process.exit(0);
}
if (out.weeks) {
  console.log(`## 試験までの週数ごとの販売（台帳は ${ledgerFrom} から。それより前は未計測）`);
  for (const [i, c] of out.weeks.current.entries()) {
    const show = (r) => (r.measured ? line('', r).slice(2).trim() : `${r.window.startDate}〜${r.window.endDate}: 未計測`);
    console.log(`- ${c.week} 週前\n  - 今回 ${show(c)}\n  - 前回 ${show(out.weeks.prior[i])}`);
  }
} else {
  console.log(`## 期間の比較${quals ? `（${quals.join('・')}）` : ''}`);
  console.log(line('前', out.pre)); console.log(line('後', out.post));
  if (out.product) { console.log(line(`${out.product.id} 前`, out.product.pre)); console.log(line(`${out.product.id} 後`, out.product.post)); }
  if (out.priorYear.truncated && out.priorYear.window) console.log(line('後のうち前年と比べる分', out.priorYear.currentSales));
  console.log(out.priorYear.window ? line(`前年同期${out.priorYear.truncated ? '（台帳の開始日から）' : ''}`, out.priorYear.sales) : `- 前年同期: 未計測（台帳は ${ledgerFrom} から）`);
  console.log(`\n## 同じ期間の変更（公開状態の記録 ${out.versions} 版から）\n${out.changes.isolated ? '- ほかの変更は見つからない' : `- 単独の効果と読めない: ${out.changes.reasons.join(' / ')}`}`);
  for (const c of out.changes.changes) console.log(`- ${c.productId ?? c.key}: ${changeLabel(c.kind)}${c.kind === 'members' || c.kind === 'price' ? ` ${c.from} → ${c.to}` : ''}（${c.changedAfter} の取得後〜${c.observedBy} の取得まで）`);
  if (out.changes.controlChanges.length) console.log(`- 同じ資格のほかの商品の変更 ${out.changes.controlChanges.length} 件: ${Object.entries(Object.groupBy(out.changes.controlChanges, (c) => changeLabel(c.kind))).map(([k, v]) => `${k} ${v.length}`).join('・')}`);
}
