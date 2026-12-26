#!/usr/bin/env node
/**
 * report-demand-map.mjs — 悩みと商品候補の地図（config/demand-map.json）の月次の読み物。月次レビュー（/monthly-review）が読む。
 * ---------------------------------------------------------------------------
 * 1. 判定日が今月末までで、まだ閉じていない商品候補と打ち手（判定か延長の理由を書く対象）
 * 2. 運営者の判断待ち（status が idea の商品候補・ハブ）
 * 3. 軸（類似／差別）ごとの実売
 * 4. 悩みの言い方（phrases）を含む GSC の検索語の表示・クリック（最新の GSC の query レポート）
 * 5. 四半期の外の調査の期限と、次に調べる資格（research.rotation）
 * 外の調査そのもの（ディープリサーチ・競合の論点地図）はしない。期限は check-competitor-scan-due の demand も出す（週次）。
 *
 * 使い方:
 *   npm run report-demand-map              # 読み物（Markdown）
 *   npm run report-demand-map -- --json    # 機械可読
 *   npm run report-demand-map -- --check   # 完走だけ（quality-audit ci）
 *   npm run report-demand-map -- --actuals [--out <dir>]  # 前年同週・直前4週の販売を <dir>（既定 .tmp/ad-revenue）へ書く。金額は Git に入れない
 * 季節別の表（重点資格×試験区分）と 30・60・90 日の着手項目は config/revenue-calendar.json の seasonRows・horizonItems（J2）
 * 季節別の表の直接費・制作の負担は、資格別の計測記録があれば実績、無ければ試算の仮定（見込み）。どちらも無ければ「未記録」
 * 終了コード: 0＝読めた / 1＝台帳が型を満たさない・打ち手の悩みの参照切れ（検査不成立ではなく正本の誤り）
 * ---------------------------------------------------------------------------
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { readDataset, readDatasetIf } from '../lib/dataset-io.mjs';
import { ConfigDemandMap } from '../lib/dataset-schemas.mjs';
import { dueJudgements, loadDemandView, painSearchMetrics, researchDue } from '../lib/demand-map.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { latestReport } from '../lib/metric-reports.mjs';
import { classifySale, loadLineupConfig } from '../lib/product-lineup.mjs';
import { qualificationKey } from '../lib/sales-by-qualification.mjs';
import { compareSales, horizonBuckets, seasonBurden, seasonRows } from '../lib/season-plan.mjs';
import { currentRecords, records } from '../lib/business-direction.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const args = parseCliArgs({ json: { type: 'boolean' }, check: { type: 'boolean' }, actuals: { type: 'boolean' }, out: { type: 'string' } });
const today = todayJst();
const monthEnd = (() => {
  const [y, m] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
})();

const map = readDatasetIf(ROOT, 'config.demand-map');
if (!map) {
  console.error('[report-demand-map] config/demand-map.json が無い'); // path-literal-ok: 利用者への案内
  process.exit(1);
}
const parsed = ConfigDemandMap.safeParse(map);
if (!parsed.success) {
  for (const issue of parsed.error.issues) console.error(`[report-demand-map] ✗ ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}
const view = loadDemandView(ROOT);
const due = dueJudgements(view, monthEnd);
const ideas = view.candidates.filter((c) => c.status === 'idea');
const hubIdeas = view.pains.flatMap((p) => (p.hubs ?? []).filter((h) => h.status === 'idea').map((h) => ({ pain: p.id, title: h.title })));
const gsc = latestReport(ROOT, 'gsc.query');
const search = gsc ? painSearchMetrics(view.pains, gsc.data.rows ?? []) : null;
const research = researchDue(map, today);

const calendarConfig = readDataset(ROOT, 'config.revenue-calendar');
const { products } = readDataset(ROOT, 'config.products');
const burden = {
  measurements: currentRecords(records(ROOT), 'measurement'),
  perHour: readDataset(ROOT, 'config.business-scenarios').perHour,
  products,
  groups: readDataset(ROOT, 'config.qualification-registry').groups,
};
const season = seasonRows({ config: calendarConfig, calendar: readDataset(ROOT, 'config.exam-calendar'), products, today })
  .map((row) => ({ ...row, burden: seasonBurden(row, burden) }));
const horizons = horizonBuckets(calendarConfig.horizonItems, today);

if (args.actuals) {
  const lineup = loadLineupConfig(ROOT);
  const salesLog = readDataset(ROOT, 'note.sales');
  const keepRate = readDataset(ROOT, 'config.channel-strategy').fees.note.keepRate;
  const qualifications = readDataset(ROOT, 'config.business-direction').qualifications.map((q) => q.id);
  const c = compareSales({ sales: salesLog.sales, classify: (id) => qualificationKey(classifySale(lineup, id)), today, qualifications, keepRate });
  const cell = (v) => (v ? `${v.count} 件・¥${v.yen.toLocaleString('ja-JP')}${v.refunds ? `・返金 ${v.refunds}` : ''}${v.rebuys ? `・同じ人の同じ商品 ${v.rebuys}` : ''}` : '観測なし');
  const span = (p) => `${p.startDate}〜${p.endDate}`;
  const unsettled = Object.entries(salesLog.months ?? {}).filter(([month, m]) => m.finalized !== true && month >= c.periods.current.startDate.slice(0, 7)).map(([month]) => month);
  const text = [`# note の販売の比較（${today}・手数料控除前。受取は控除後の割合 ${keepRate} を掛けた見込）`, '',
    `今期 ${span(c.periods.current)}・前年同週 ${span(c.periods.previousYear)}・直前 ${span(c.periods.previous)}。未確定の月: ${unsettled.join('・') || 'なし'}`, '',
    '| 資格 | 今期（受取の見込） | 前年同週と直前4週 |', '|---|---|---|',
    ...c.rows.map((r) => `| ${r.qualification} | ${cell(r.current)}（${r.expectedNetYen === null ? '—' : `¥${r.expectedNetYen.toLocaleString('ja-JP')}`}） | 前年 ${cell(r.previousYear)}／直前 ${cell(r.previous)}・減った既刊 ${r.declined ? r.declined.length : '—'} 本 |`), '',
    '含まないもの: KDP（月次だけ）・ココナラ・広告・転職の報酬（足し合わせない）。固定費は資格へ分けず record-operating-costs の記録、運営の負担は添削などの作業区分で読む。', ''].join('\n');
  const dir = args.out ? resolve(args.out) : join(ROOT, '.tmp/ad-revenue');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'season-actuals.md'), text);
  console.log(`[report-demand-map] ${join(dir, 'season-actuals.md')} を書き出し（資格 ${c.rows.length}・販売記録 ${salesLog.sales.length} 件）`);
  process.exit(0);
}

const result = {
  season,
  horizons,
  check: 'report-demand-map',
  today,
  until: monthEnd,
  counted: { pains: view.pains.length, positions: view.positions.length, candidates: view.candidates.length, actions: view.actions.length, gscQueries: gsc ? (gsc.data.rows ?? []).length : null },
  dueJudgements: due,
  pendingDecisions: { candidates: ideas.map((c) => ({ id: c.id, title: c.title, card: c.card ?? null })), hubs: hubIdeas },
  axisTotals: view.axisTotals,
  painSearch: search ? { source: gsc.ref, period: { startDate: gsc.data.meta?.startDate ?? null, endDate: gsc.data.meta?.endDate ?? null }, pains: search } : null,
  research,
  errors: view.errors,
};

if (args.check) {
  console.log(`[report-demand-map] 完走: 悩み ${view.pains.length}・商品候補 ${view.candidates.length}・打ち手 ${view.actions.length}・GSC 検索語 ${result.counted.gscQueries ?? '未取得'}`);
} else if (args.json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  const L = [];
  L.push(`# 悩みと商品候補の月次（${today}・判定日 ${monthEnd} まで）`, '');
  L.push(`対象: 悩み ${view.pains.length}・立場 ${view.positions.length}・商品候補 ${view.candidates.length}・打ち手 ${view.actions.length}`, '');
  L.push('## 重点資格の季節別（日付は台帳にある分だけ）', '', '| 資格・区分 | 日程 | 入口・既刊・次の追加 | 直接費 | 制作の負担（時間） | 区分 |', '|---|---|---|---|---|---|');
  for (const s of season) L.push(`| ${s.qualification} ${s.section} | 試験 ${s.date ?? '未発表'}・締切 ${s.deadline ?? '未発表'}・需要期 ${s.peak ?? '未定'}・判定 ${s.judgment ?? '未定'} | ${s.freeEntry}・販売中 ${s.selling} 件・${s.nextAdd}・担当 ${s.owner} | ${s.burden.directCost.text} | ${s.burden.workload.text} | ${s.burden.basis} |`);
  L.push('', '前年同週・受取の見込・返金・買い直しは npm run report-demand-map -- --actuals（出力は .tmp/ad-revenue/）', '');
  L.push('## 30・60・90日の着手項目と判断期限（案）', '');
  for (const [key, label] of [['overdue', '期限を過ぎた'], ['30', '30日以内'], ['60', '31〜60日'], ['90', '61〜90日']]) {
    L.push(`### ${label}`, '', ...(horizons[key].length ? horizons[key].map((h) => `- ${h.decideBy}（${h.qualification}）${h.item}。見送り: ${h.dropIf}`) : ['- なし']), '');
  }
  L.push('## 判定日が来た候補・打ち手（判定か延長の理由を書く）', '');
  if (due.length === 0) L.push('- 0 件（判定日が今月末までのものは無い）');
  for (const d of due) L.push(`- ${d.id}（${d.status}・判定日 ${d.date}）${d.title} — 停止条件: ${d.stop ?? '—'}`);
  L.push('', '## 運営者の判断待ち', '');
  L.push(`- 商品候補 ${ideas.length} 件: ${ideas.map((c) => `${c.id}${c.card ? `（${c.card}）` : ''}`).join('・') || 'なし'}`);
  L.push(`- ハブ ${hubIdeas.length} 件: ${hubIdeas.map((h) => h.title).join(' / ') || 'なし'}`);
  L.push('', '## 軸ごとの実売（販売中の候補だけ）', '');
  for (const [axis, label] of [['similar', '類似'], ['differentiated', '差別']]) {
    const t = view.axisTotals[axis];
    L.push(`- ${label}: 候補 ${t.candidates}・販売中 ${t.selling}・${t.selling ? `${t.count} 件・¥${t.yen.toLocaleString('ja-JP')}` : '販売前'}`);
  }
  L.push('', '## 悩みの言い方を含む検索語（GSC）', '');
  if (!search) L.push('- 未取得（GSC の query レポートが無い）');
  else {
    L.push(`出典: ${gsc.ref}（${result.painSearch.period.startDate ?? '?'}〜${result.painSearch.period.endDate ?? '?'}）`, '');
    for (const p of search) L.push(`- ${p.label}: ${p.queries} 語・表示 ${p.impressions}・クリック ${p.clicks}${p.top.length ? `（${p.top.map((t) => `${t.query} ${t.impressions}/${t.clicks}・${t.position}位`).join('、')}）` : ''}`);
  }
  L.push('', '## 四半期の外の調査', '');
  L.push(research.last ? `- 前回: ${research.last.date} ${research.last.qualification}（${research.last.scope}）` : '- 前回: なし');
  L.push(`- 次: ${research.next}・期限 ${research.dueDate}${research.due ? '（DUE）' : ''}。手順は docs/strategy/13「悩みの軸」の運用`);
  if (view.errors.length) L.push('', '## 正本の不整合', '', ...view.errors.map((e) => `- ${e}`));
  console.log(L.join('\n'));
}
process.exit(view.errors.length ? 1 : 0);
