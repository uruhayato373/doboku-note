/**
 * Google Search Console データ取得スクリプト
 *
 * Usage:
 *   npm run fetch-gsc-data                              # 過去28日、クエリ別（上位100）
 *   npm run fetch-gsc-data -- --days 7                  # 過去7日
 *   npm run fetch-gsc-data -- --dimension page          # ページ別（単一ディメンション・後方互換）
 *   npm run fetch-gsc-data -- --dimensions page,query   # ページ×クエリ（複数ディメンション）
 *   npm run fetch-gsc-data -- --dimensions page,query --all  # 全行（25,000 件単位でページング）
 *   npm run fetch-gsc-data -- --limit 5000             # 総行数上限 5,000（25,000 超で自動ページング）
 *   npm run fetch-gsc-data -- --query "技術士"          # クエリフィルタ
 *   npm run fetch-gsc-data -- --page "/docs/"           # URLフィルタ（部分一致）
 *
 *   npm run fetch-gsc-data -- --page "/standards/" --out .tmp/standards.json  # 調査の結果をファイルに出す
 *
 * 保存: 正本の条件（絞り込みなし・全行・query/page/page×query は 28 日・date は 7 日）の取得だけを data/gsc/reports/ に書く。
 *       絞り込みや行数の上限にかかった取得は表示だけで、書くなら --out で作業用のファイルを指す（scripts/lib/report-contract.mjs）。
 *
 * 注意: Search Analytics API は全行の返却を保証しない（sampling / privacy filtering で欠落し得る）。
 *       cannibalization / content-decay 分析には page×query を週次で取得する（fetch-metrics.yml）。
 */

import { google } from "googleapis";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { dirname } from "path";
import { REPORT_KINDS, writeReport } from "../lib/metric-reports.mjs";
import { gscContractIssues } from "../lib/report-contract.mjs";
import { getDateRange, validateRange } from "../lib/gsc-date-range.mjs";
import { loadLocalEnv } from "../lib/local-env.mjs";
import { fetchGscPages } from "../lib/gsc-pagination.mjs";
import { GSC_PROPERTY } from "../lib/site-identity.mjs";
import { parseCliArgs } from "../lib/cli-args.mjs";


import { isCliEntry } from '../lib/cli-run.mjs';

// ── Config ──

const DEFAULT_DAYS = 28;
const DEFAULT_LIMIT = 100;
const DEFAULT_DIMENSION = "query";
/** Search Analytics API の 1 リクエストあたり最大行数。 */
const API_PAGE_SIZE = 25000;

// ── CLI args ──

const FLAGS = {
  "start-date": { type: "string" },
  "end-date": { type: "string" },
  exact: { type: "boolean" },
  country: { type: "string" },
  device: { type: "string" },
  days: { type: "string", default: String(DEFAULT_DAYS) },
  dimension: { type: "string", default: DEFAULT_DIMENSION }, // 後方互換の単一ディメンション
  dimensions: { type: "string" }, // 複数ディメンション（--dimensions 指定時）
  limit: { type: "string", default: String(DEFAULT_LIMIT) },
  all: { type: "boolean" },
  query: { type: "string" },
  page: { type: "string" },
  out: { type: "string" }, // 正本の枠でなくこのファイルに書く（調査用）
};

function parseArgs() {
  const args = process.argv.slice(2);
  // 知らない引数は拒否する（parseCliArgs は無視するので先に確かめる。値として読まれる引数は飛ばす）
  for (let i = 0; i < args.length; i++) {
    const flag = args[i].startsWith("--") && Object.hasOwn(FLAGS, args[i].slice(2)) ? FLAGS[args[i].slice(2)] : null;
    if (!flag) throw new Error(`Unknown argument: ${args[i]}`);
    if (flag.type !== "boolean") i++;
  }
  const parsed = parseCliArgs(FLAGS, args);
  const opts = {
    days: parseInt(parsed.days, 10),
    // カンマ区切り（例: page,query）。前後空白を除去。
    dimensions: parsed.dimensions === null
      ? null
      : parsed.dimensions
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    dimension: parsed.dimension,
    limit: parseInt(parsed.limit, 10),
    all: parsed.all,
    query: parsed.query,
    page: parsed.page,
    out: parsed.out,
  };
  for (const key of ["startDate", "endDate", "country", "device"]) if (parsed[key] != null) opts[key] = parsed[key];
  if (parsed.exact) opts.exact = true;

  // 実効ディメンション配列を確定（--dimensions 優先・無ければ単一 --dimension）。
  opts.effectiveDimensions =
    opts.dimensions && opts.dimensions.length > 0
      ? opts.dimensions
      : [opts.dimension];

  if (!Number.isInteger(opts.limit) || opts.limit < 1) throw new Error("Invalid limit");
  getDateRange(opts.days);
  return opts;
}

// ── Auth ──

export function getAuth() {
  loadLocalEnv();
  const keyPath = process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH;

  if (!keyPath || !existsSync(keyPath)) throw new Error("GSC credential file unavailable; check GOOGLE_SERVICE_ACCOUNT_KEY_PATH");

  const key = JSON.parse(readFileSync(keyPath, "utf-8"));

  return new google.auth.GoogleAuth({
    credentials: key,
    scopes: ["https://www.googleapis.com/auth/webmasters.readonly"],
  });
}

// ── Fetch ──

export async function fetchSearchAnalytics(auth, opts, searchconsole = google.searchconsole({ version: "v1", auth })) {
  const { startDate, endDate } = opts.startDate || opts.endDate
    ? validateRange(opts.startDate, opts.endDate) : getDateRange(opts.days);
  const dimensions = opts.effectiveDimensions;

  // 総行数上限: --all なら無制限、そうでなければ --limit。
  const rowCap = opts.all ? Infinity : opts.limit;

  const dimensionFilters = [];
  if (opts.query) {
    dimensionFilters.push({ dimension: "query", operator: opts.exact ? "equals" : "contains", expression: opts.query });
  }
  if (opts.page) {
    dimensionFilters.push({ dimension: "page", operator: opts.exact ? "equals" : "contains", expression: opts.page });
  }
  for (const dimension of ["country", "device"]) {
    if (opts[dimension]) dimensionFilters.push({ dimension, operator: "equals", expression: opts[dimension] });
  }
  const filterGroups =
    dimensionFilters.length > 0 ? [{ filters: dimensionFilters }] : undefined;

  const requests = [];
  const responseAggregationTypes = new Set();
  const paged = await fetchGscPages({
    rowCap,
    pageSize: API_PAGE_SIZE,
    fetchPage: async ({ startRow, rowLimit }) => {
      const requestBody = { startDate, endDate, dimensions, rowLimit, startRow, dataState: "final", type: "web" };
      requestBody.aggregationType = opts.aggregationType ?? "auto";
      if (filterGroups) requestBody.dimensionFilterGroups = filterGroups;
      const res = await searchconsole.searchanalytics.query({ siteUrl: GSC_PROPERTY, requestBody });
      requests.push({ ...requestBody, returnedRows: res.data.rows?.length ?? 0 });
      if (res.data.responseAggregationType) responseAggregationTypes.add(res.data.responseAggregationType);
      return res.data.rows || [];
    },
  });

  return {
    meta: {
      siteUrl: GSC_PROPERTY,
      dataState: "final",
      type: "web",
      timeZone: "America/Los_Angeles",
      fetchedAt: new Date().toISOString(),
      aggregationType: opts.aggregationType ?? "auto",
      responseAggregationTypes: [...responseAggregationTypes],
      requests,
      filters: dimensionFilters,
      startDate,
      endDate,
      dimensions,
      // 後方互換: 単一ディメンション時は従来どおり dimension も残す。
      ...(dimensions.length === 1 ? { dimension: dimensions[0] } : {}),
      limit: opts.all ? null : opts.limit,
      pages_fetched: paged.pagesFetched,
      row_count: paged.rows.length,
      truncated: paged.truncated,
      api_note:
        "Search Analytics API は全行の返却を保証しない。page/query の明細は計算資源上の制約等で一部が欠落し得る。" +
        "row_count は startRow ページングの合算実測値であり、母集合全体とは限らない。",
    },
    rows: paged.rows,
  };
}

// ── Output ──

function printSummary(data) {
  const { meta, rows } = data;
  const dimLabel = (meta.dimensions || [meta.dimension]).join(" × ");
  console.log(`\n期間: ${meta.startDate} 〜 ${meta.endDate}`);
  console.log(`ディメンション: ${dimLabel}`);
  console.log(`件数: ${rows.length}（pages=${meta.pages_fetched}${meta.truncated ? " / truncated" : ""}）\n`);

  if (rows.length === 0) {
    console.log("データがありません。");
    return;
  }

  const totals = rows.reduce(
    (acc, r) => ({
      clicks: acc.clicks + r.clicks,
      impressions: acc.impressions + r.impressions,
    }),
    { clicks: 0, impressions: 0 }
  );
  console.log(
    `合計: ${totals.clicks.toLocaleString()} clicks / ${totals.impressions.toLocaleString()} impressions\n`
  );

  const header = `${"#".padStart(3)} | ${dimLabel.substring(0, 50).padEnd(50)} | ${"clicks".padStart(7)} | ${"impr".padStart(7)} | ${"CTR".padStart(6)} | ${"pos".padStart(5)}`;
  console.log(header);
  console.log("-".repeat(header.length));

  rows.slice(0, 30).forEach((row, i) => {
    const key = (row.keys || []).join(" | ").substring(0, 50).padEnd(50);
    const clicks = row.clicks.toString().padStart(7);
    const impressions = row.impressions.toString().padStart(7);
    const ctr = (row.ctr * 100).toFixed(1).padStart(5) + "%";
    const position = row.position.toFixed(1).padStart(5);
    console.log(
      `${(i + 1).toString().padStart(3)} | ${key} | ${clicks} | ${impressions} | ${ctr} | ${position}`
    );
  });

  if (rows.length > 30) {
    console.log(`\n... 他 ${rows.length - 30} 件（JSONファイルに全件出力）`);
  }
}

/** 取得結果を書く。正本の条件ならレポートの枠、違うなら --out のファイルだけ。{ ref } か { ref: null, issues } */
export function saveResult(root, data, { effectiveDimensions, out }) {
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${JSON.stringify(data)}\n`);
    return { ref: out, issues: [] };
  }
  const section = effectiveDimensions.join("-"); // page,query → 枠 page-query（metrics-analyzer が参照）
  const known = Object.values(REPORT_KINDS).find((k) => k.source === "gsc" && k.section === section);
  const issues = known ? gscContractIssues(known.id, data) : [`枠の無いディメンション ${section}`];
  if (issues.length) return { ref: null, issues };
  return { ref: writeReport(root, known.id, data).ref, issues };
}

function saveJson(data, opts) {
  const { ref, issues } = saveResult(".", data, opts);
  if (ref) console.log(`\n出力: ${ref}`);
  // main のワークフローは deploy まで古い引数を渡すので、枠に書かないことは失敗にしない（直前の正本の記録が残る）
  else console.log(`\n保存しない（正本の取得条件と違う: ${issues.join(" / ")}）。残すなら --out <ファイル>`);
}

// ── Main ──

async function main() {
  const opts = parseArgs();

  console.log("Google Search Console データ取得中...");

  const auth = getAuth();
  const data = await fetchSearchAnalytics(auth, opts);

  printSummary(data);
  saveJson(data, opts);
}

if (isCliEntry(import.meta.url)) main().catch((e) => {
  if (e.code === "EEXIST") {
    console.error("Snapshot already exists for this second. Retry to append a new file; history was not overwritten.");
  } else if (e.code === 403) {
    console.error(
      "Error: アクセス権がありません。\n" +
        "GSCプロパティにサービスアカウントのメールアドレスを追加してください。"
    );
  } else if (e.code === 401) {
    console.error("Error: 認証に失敗しました。鍵ファイルを確認してください。");
  } else {
    console.error("GSC fetch failed. Check arguments, credentials and connectivity (response details withheld).");
  }
  process.exit(1);
});
