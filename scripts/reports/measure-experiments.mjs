#!/usr/bin/env node
/**
 * measure-experiments.mjs — 実験台帳（data/business/experiments.json）のうち `measure` 仕様を持つ running / measuring の
 * 実験について、前後の窓で GA4 / GSC / 売上台帳を測り、`measurements[]` に自動計測を追記する。
 *
 * なぜ: 前後比較が手作業（/nsm-experiment measure）で、EXP-007/008 は期限を数週間過ぎても測られなかった。
 * 測るのは CI、裁定は週次レビュー（VERDICT_DUE でトリアージ対象になる）と分ける。
 *
 * 仕様と判定の目安: scripts/lib/experiment-measure.mjs（specErrors / measureWindows / verdictHint）
 * 冪等: 同じ仕様（specHash）・同じ事後窓の終わりの自動計測があれば追記しない。history は触らない
 * （CLOSE_DUE の経過日数を自動計測でリセットしない）。
 *
 * Usage:
 *   node scripts/reports/measure-experiments.mjs            # dry-run（測って表示）
 *   node scripts/reports/measure-experiments.mjs --commit   # 台帳へ追記
 *
 * exit: 0 成功（対象 0 件を含む・件数を出力）/ 1 取得失敗あり / 2 検査不成立（API が要るのに認証なし・仕様不正）
 *
 * npm run measure-experiments — measure仕様の前後比較と、measurementPlan.kind=affiliate-designの案別実測を追記。後者は保存済みga4.affiliate-experimentを使用し、未取得・打切り・同じ取得は追記しない。既定dry-run、--commitで台帳へ書く。CIはfetch-metricsのpublish内。売上は窓にかかる全月が確定・検算されるまで途中扱い
 */
import { readFileSync } from 'node:fs';
import { loadLocalEnv } from '../lib/local-env.mjs';
import { jst } from '../lib/business-direction.mjs';
import { normPath, foldGsc } from '../lib/growth-pack.mjs';
import { specErrors, specHash, measureWindows, verdictHint, deltaPct, sumSales, sumGscPages, sumBingPages, bingCovers, alreadyMeasured, inScope, salesWindowFinalized } from '../lib/experiment-measure.mjs';
import { buildContentIndex } from '../lib/content-index.mjs';
import { datasetPath, latestFile } from '../lib/datasets.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { writeDataset } from '../lib/dataset-write.mjs';
import { latestReport } from '../lib/metric-reports.mjs';
import { SITE_ORIGIN } from '../lib/site-identity.mjs';
import { recordAffiliateExperimentMeasurements } from '../lib/affiliate-experiment-report.mjs';
import { concurrentChanges } from '../lib/product-change-log.mjs';
import { loadChangeLog } from '../lib/product-change-history.mjs';
import { toLedgerProductId } from '../lib/sales-normalize.mjs';
import { ga4FromEnv, japanFilter, spamExclusion, andFilter, runReportAll, runPageReport } from '../lib/ga4-client.mjs';
import { getAuth, fetchSearchAnalytics } from '../fetch-gsc-data/fetch-gsc-data.mjs';

loadLocalEnv();

const TAG = '[measure-experiments]';
const LEDGER = datasetPath('business.experiments');
const SALES = datasetPath('note.sales');

async function ga4Value(ga4, spec, windows) {
  const ranges = [{ ...windows.pre, name: 'pre' }, { ...windows.post, name: 'post' }];
  const event = spec.metric.startsWith('ga4.event:') ? spec.metric.slice('ga4.event:'.length) : null;
  const filters = [japanFilter()];
  if (event) filters.push({ filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: event } } });
  else {
    filters.push(spamExclusion());
    if (spec.scope.source === 'google') {
      filters.push({ filter: { fieldName: 'sessionSource', stringFilter: { matchType: 'EXACT', value: 'google' } } });
      filters.push({ filter: { fieldName: 'sessionDefaultChannelGroup', stringFilter: { matchType: 'EXACT', value: 'Organic Search' } } });
    }
  }
  const report = await (event ? runPageReport : runReportAll)(ga4.client, {
    property: ga4.property,
    dateRanges: ranges.map(({ startDate, endDate, name }) => ({ startDate, endDate, name })),
    dimensions: [{ name: event ? 'pagePath' : 'landingPage' }],
    metrics: [{ name: event ? 'eventCount' : 'sessions' }],
    dimensionFilter: andFilter(filters),
  });
  const iRange = report.dimensionHeaders.indexOf('dateRange');
  const out = { pre: 0, post: 0 };
  for (const r of report.rows) {
    const d = r.dimensionValues.map((x) => x.value);
    if (!inScope(normPath(d[0]), spec.scope)) continue;
    out[d[iRange]] += Number(r.metricValues[0].value) || 0;
  }
  return { pre: { value: out.pre, volume: out.pre }, post: { value: out.post, volume: out.post } };
}

async function gscValue(auth, spec, windows, legacy) {
  // 検索語で絞る実験（scope.queries）はページ×検索語で取る。ページが 1 つなら API 側でそのページに絞る
  const byQuery = Boolean(spec.scope.queries);
  const onePage = byQuery && spec.scope.pages?.length === 1 ? { page: `${SITE_ORIGIN}${spec.scope.pages[0]}`, exact: true } : {};
  const one = async (w) => {
    const res = foldGsc(await fetchSearchAnalytics(auth, { startDate: w.startDate, endDate: w.endDate, effectiveDimensions: byQuery ? ['page', 'query'] : ['page'], all: true, country: 'jpn', ...onePage }));
    return sumGscPages(res.rows.map((r) => ({ ...r, page: legacy.get(r.page) ?? r.page })), spec);
  };
  return { pre: await one(windows.pre), post: await one(windows.post) };
}

/** 売上の実験の期間に、対象の商品の価格・題名・説明・収録の変更が重なっていないか（単独の効果と読めない理由の一覧）。版が 1 つしか読めなければ調べられない */
function salesConstraints(log, spec, windows) {
  if (log.versions < 2) return ['公開状態の過去の版が読めず、同じ期間の変更を調べていない（npm run compare-note-sales で確かめる）'];
  const { productIds = [], productPrefix } = spec.scope;
  const targets = (c) => Boolean(c.productId) && [c.productId, toLedgerProductId(c.productId)].some((id) => productIds.includes(id) || (productPrefix && id.startsWith(productPrefix)));
  return concurrentChanges({ log, windows, targets }).reasons;
}

async function main() {
  const commit = process.argv.includes('--commit');
  const ledger = readDataset('.', 'business.experiments');
  const today = jst();
  const targets = ledger.experiments.filter((e) => ['running', 'measuring'].includes(e.status) && e.measure);
  const invalid = targets.map((e) => [e.id, specErrors(e.measure)]).filter(([, errs]) => errs.length);
  for (const [id, errs] of invalid) console.error(`${TAG} ${id}: measure 仕様が不正（${errs.join(' / ')}）`);
  if (invalid.length) return 2;

  let ga4 = null, gscAuth = null, legacy = null;
  const needs = (prefix) => targets.some((e) => e.measure.metric.startsWith(prefix));
  try {
    if (needs('ga4.')) ga4 = ga4FromEnv();
    if (needs('gsc.')) { gscAuth = getAuth(); legacy = buildContentIndex().legacy; }
  } catch (e) {
    console.error(`${TAG} 検査不成立: ${e.message}`);
    return 2;
  }
  // Bing は CI が週 1 回書く記録（bing.snapshots）のページ別を読む。無い・区画が失敗なら検査不成立（0 と読まない）
  let bingRows = null;
  if (needs('bing.')) {
    const file = latestFile('.', 'bing.snapshots');
    const page = file ? JSON.parse(readFileSync(file, 'utf8')).sections?.page : null;
    if (!page?.ok) {
      console.error(`${TAG} 検査不成立: Bing Webmaster のページ別の記録が無い（${file ?? 'bing.snapshots なし'}）`);
      return 2;
    }
    bingRows = page.rows ?? [];
    console.log(`${TAG} Bing のページ別 ${bingRows.length} 行（${file}）`);
  }
  const salesLedger = needs('sales.') ? JSON.parse(readFileSync(SALES, 'utf8')) : { sales: [] };
  const sales = salesLedger.sales;
  const productChanges = needs('sales.') ? loadChangeLog('.') : null;
  // 売上は note の確定日（翌月 2 日）以降に取得・検算された月だけを確定扱いにする（未確定を target-missed と誤読しない）
  const salesThrough = sales.reduce((a, s) => (s.date > a ? s.date : a), '');

  const design = recordAffiliateExperimentMeasurements(ledger, latestReport('.', 'ga4.affiliate-experiment'), new Date().toISOString());
  console.log(`${TAG} 意匠実験: 対象 ${design.targets} 件 / 追記 ${design.appended} / データ待ち・取得済み ${design.waiting}`);
  let appended = design.appended, skipped = 0, waiting = 0;
  const failures = [];
  for (const e of targets) {
    const spec = e.measure;
    const windows = measureWindows(spec, e.started_at, today);
    if (!windows) { waiting++; console.log(`${TAG} ${e.id}: 事後窓が未開始（GSC 確定前）`); continue; }
    if (spec.metric.startsWith('sales.') && !salesWindowFinalized(salesLedger.months, windows.pre, windows.post)) windows.complete = false;
    if (spec.metric.startsWith('bing.') && !bingCovers(bingRows, windows.post)) windows.complete = false;
    const hash = specHash(spec);
    if (alreadyMeasured(e, hash, windows.post, windows.complete)) { skipped++; continue; }
    try {
      const v = spec.metric.startsWith('sales.') ? { pre: sumSales(sales, spec, windows.pre), post: sumSales(sales, spec, windows.post) }
        : spec.metric.startsWith('bing.') ? { pre: sumBingPages(bingRows, spec, windows.pre), post: sumBingPages(bingRows, spec, windows.post) }
        : spec.metric.startsWith('ga4.') ? await ga4Value(ga4, spec, windows)
          : await gscValue(gscAuth, spec, windows, legacy);
      const m = {
        source: 'auto', measuredAt: new Date().toISOString(), specHash: hash, metric: spec.metric,
        pre: { ...windows.pre, ...v.pre }, post: { ...windows.post, ...v.post }, complete: windows.complete,
        ...(spec.metric.startsWith('sales.') ? { salesLedgerThrough: salesThrough || null, constraints: salesConstraints(productChanges, spec, windows) } : {}),
        deltaPct: deltaPct(spec, v.pre, v.post, windows), verdictHint: verdictHint(spec, v.pre, v.post, windows),
      };
      (e.measurements ??= []).push(m);
      appended++;
      console.log(`${TAG} ${e.id}: ${spec.metric} ${m.pre.value} → ${m.post.value}（日あたり ${m.deltaPct ?? '—'}%・${m.complete ? '確定' : '途中'}）→ ${m.verdictHint}${m.constraints?.length ? `（単独の効果と読めない: ${m.constraints.join(' / ')}）` : ''}`);
    } catch (err) {
      failures.push(e.id);
      console.error(`${TAG} ${e.id}: 取得失敗 ${String(err?.message ?? err).slice(0, 200)}`);
    }
  }
  console.log(`${TAG} 対象 ${targets.length} 件（measure 仕様あり）/ 追記 ${appended} / 計測済みで省略 ${skipped} / 事後窓待ち ${waiting} / 失敗 ${failures.length}`);
  if (appended && commit) {
    ledger.updated_at = new Date().toISOString();
    writeDataset('.', 'business.experiments', ledger);
    console.log(`${TAG} → ${LEDGER}`);
  } else if (appended) console.log(`${TAG} dry-run（--commit で台帳へ追記）`);
  return failures.length ? 1 : 0;
}

main().then(
  (code) => { process.exitCode = code; },
  (e) => { console.error(`${TAG} 失敗: ${e?.stack ?? e}`); process.exitCode = 1; },
);
