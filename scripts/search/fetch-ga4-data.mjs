/**
 * Google Analytics 4 Data API 取得スクリプト
 *
 * NSM = 月間オーガニック検索流入ユーザー数 を測定するためのメトリクス取得。
 *
 * Usage:
 *   npm run fetch-ga4-data                                 # 過去28日、チャネル別
 *   npm run fetch-ga4-data -- --days 7                     # 過去7日
 *   npm run fetch-ga4-data -- --dimension date             # 日付別
 *   npm run fetch-ga4-data -- --dimension channel          # チャネル別（default）
 *   npm run fetch-ga4-data -- --dimension page             # ページ別
 *   npm run fetch-ga4-data -- --metric activeUsers,sessions  # メトリクス絞り込み
 *   npm run fetch-ga4-data -- --organic-only               # organic search のみ
 *   npm run fetch-ga4-data -- --dimension sourceMedium --sns-only  # SNS流入 source×medium 別（x/instagram/youtube/note）
 *   npm run fetch-ga4-data -- --limit 50                   # 上位50件
 *   npm run fetch-ga4-data -- --dimension page --adsense   # AdSense の収益（ページ別。--dimension adUnit で広告ユニット別）
 *     罠: GA4 と AdSense のリンクは 2026-11-23 から。それより前の日は 0 円で返る（欠測であって収益 0 ではない）。収益は国で絞らない
 *   npm run fetch-ga4-data -- --include-all                # bot/海外を含める（既定では除外）
 *
 * フィルタ既定動作（2026-05-17 以降）:
 *   - country = Japan に絞る（海外 direct/bing bot 排除）
 *   - source = (not set) を除外（GA4 計測ノイズ）
 *   - bot 典型の参照スパムを除外（`.claude/knowledge/reference/measurement-incidents.md` 2026-04-26 参照）
 *   過去データ仕様に戻すには `--include-all` を付与。
 *
 * 必要な環境変数 (.env.local):
 *   GOOGLE_SERVICE_ACCOUNT_KEY_PATH=./credentials/gsc-service-account.json
 *   GA4_PROPERTY_ID=<9桁程度のプロパティID>
 */

import { BetaAnalyticsDataClient } from "@google-analytics/data";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";
import { reportIdOf, writeReport } from "../lib/metric-reports.mjs";
import { datasetPath } from "../lib/datasets.mjs";
import { parseCliArgs } from "../lib/cli-args.mjs";
import { loadLocalEnv } from "../lib/local-env.mjs";
import { SPAM_REFERRAL_SOURCES, runPageReport } from "../lib/ga4-client.mjs";

loadLocalEnv();

// ── Config ──

const DEFAULT_DAYS = 28;
const DEFAULT_LIMIT = 100;
const DEFAULT_DIMENSION = "channel";

// ディメンション別名 → GA4 API 実名
const DIMENSION_MAP = {
  date: "date",
  channel: "sessionDefaultChannelGroup",
  page: "pagePath",
  source: "sessionSource",
  medium: "sessionMedium",
  sourceMedium: "sessionSourceMedium",
  country: "country",
  // 動画パック単位の送客計測（DN-0110 Phase 3）。utm_campaign に packId を入れているので
  // campaign 別に見ると「どの企画が実際に人を連れてきたか」が分かる。
  // campaignContent は utm_content（longform / shorts）＝配信形式の切り分け。
  campaign: "sessionCampaignName",
  campaignContent: "sessionManualAdContent",
  // AdSense の広告ユニット（--adsense と組む）
  adUnit: "adUnitName",
};

// spam 除外を適用してよい（sessionSource を fieldName に取れる）dimension
const SOURCE_LIKE_DIMENSIONS = ["sessionSource", "sessionSourceMedium"];

// SNS 流入の source 集合を UTM SSOT (utm-templates.json) から読む。
// ハードコードせず、真実源の channels[].source をユニーク化して返す。
function getSnsSources() {
  try {
    const cfg = JSON.parse(readFileSync(datasetPath("config.utm-templates"), "utf-8"));
    const sources = Object.values(cfg.channels || {})
      .map((c) => c.source)
      .filter(Boolean);
    return [...new Set(sources)];
  } catch {
    // config が読めない場合の安全側フォールバック（真実源が動いたら上で拾える）
    return ["x", "instagram", "youtube", "note"];
  }
}

// デフォルトメトリクスセット（NSM 関連）
const DEFAULT_METRICS = [
  "activeUsers",        // ユニークユーザー (NSM)
  "sessions",
  "screenPageViewsPerSession",
  "averageSessionDuration",
  "engagementRate",
  "bounceRate",
];

// AdSense の収益の取得（--adsense）。並びの先頭で降順に並べる
const ADSENSE_METRICS = ["totalAdRevenue", "publisherAdImpressions", "publisherAdClicks", "screenPageViews"];

// bot/スパム参照元の既定ブロックリストは lib/ga4-client.mjs の SPAM_REFERRAL_SOURCES が真実源
// （追加判明したらそちらへ追記する）

// ── CLI args ──

function parseArgs() {
  const a = parseCliArgs({
    days: { type: "integer", default: DEFAULT_DAYS },
    dimension: { type: "string", default: DEFAULT_DIMENSION },
    limit: { type: "integer", default: DEFAULT_LIMIT },
    metrics: { type: "string", alias: "--metric" },
    event: { type: "string" },
    "organic-only": { type: "boolean" },
    // SNS 流入のみ（sessionSource を utm-templates.json の SNS source 集合に絞る）
    "sns-only": { type: "boolean" },
    // 過去仕様（フィルタなし）に戻す。bot 由来か否かを生で確認したい時に使う
    "include-all": { type: "boolean" },
    "no-japan-only": { type: "boolean" },
    "no-exclude-spam": { type: "boolean" },
    // AdSense の収益（指標を固定し、国で絞らない。収益は日本以外の閲覧からも入る）
    adsense: { type: "boolean" },
  });
  return {
    days: a.days,
    dimension: a.dimension,
    limit: a.limit,
    metrics: a.adsense ? ADSENSE_METRICS : a.event === 'note_cta_click' ? ['eventCount'] : a.metrics === null ? DEFAULT_METRICS : a.metrics.split(",").map((m) => m.trim()),
    adsense: a.adsense,
    eventName: a.event,
    organicOnly: a.organicOnly,
    snsOnly: a.snsOnly,
    // 既定で日本・bot 除外を ON（measurement-incidents.md 2026-04-26 参照）
    japanOnly: !(a.adsense || a.includeAll || a.noJapanOnly),
    excludeSpam: !(a.includeAll || a.noExcludeSpam),
  };
}

// ── Auth ──

function getClient() {
  const keyPath = process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH;
  const propertyId = process.env.GA4_PROPERTY_ID;

  if (!keyPath) {
    console.error(
      "Error: GOOGLE_SERVICE_ACCOUNT_KEY_PATH が .env.local に設定されていません。\n" +
        "Step 1 (GSC) と同じサービスアカウント鍵を使用します。"
    );
    process.exit(1);
  }

  if (!propertyId) {
    console.error(
      "Error: GA4_PROPERTY_ID が .env.local に設定されていません。\n\n" +
        "取得手順:\n" +
        "1. https://analytics.google.com にアクセス\n" +
        "2. 管理（歯車）→ プロパティ設定 → プロパティ ID（9桁程度の数字）\n" +
        "3. .env.local に追加:\n" +
        "   GA4_PROPERTY_ID=123456789"
    );
    process.exit(1);
  }

  if (!existsSync(keyPath)) {
    console.error(`Error: 鍵ファイルが見つかりません: ${keyPath}`);
    process.exit(1);
  }

  const credentials = JSON.parse(readFileSync(keyPath, "utf-8"));

  return {
    client: new BetaAnalyticsDataClient({ credentials }),
    propertyId: `properties/${propertyId}`,
  };
}

// ── Date helpers ──

function formatDate(date) {
  return date.toISOString().split("T")[0];
}

function getDateRange(days) {
  const end = new Date();
  end.setDate(end.getDate() - 1); // GA4 データは前日まで比較的信頼できる
  const start = new Date(end);
  start.setDate(start.getDate() - days + 1);
  return { startDate: formatDate(start), endDate: formatDate(end) };
}

// ── Fetch ──

async function fetchGa4(client, propertyId, opts) {
  if (opts.eventName && (opts.eventName !== 'note_cta_click' || opts.dimension !== 'campaign')) {
    throw new Error('--event は --dimension campaign --event note_cta_click のみ対応');
  }
  const dimensionName = DIMENSION_MAP[opts.dimension] || opts.dimension;
  const { startDate, endDate } = getDateRange(opts.days);

  const request = {
    property: propertyId,
    dateRanges: [{ startDate, endDate }],
    dimensions: [{ name: dimensionName }],
    metrics: opts.metrics.map((m) => ({ name: m })),
    limit: opts.limit,
    orderBys: [
      { metric: { metricName: opts.metrics[0] }, desc: true },
    ],
  };

  // dimensionFilter を AND で組み立て
  const andFilters = [];
  if (opts.eventName) andFilters.push({ filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: opts.eventName } } });

  if (opts.organicOnly) {
    andFilters.push({
      filter: {
        fieldName: "sessionDefaultChannelGroup",
        stringFilter: { matchType: "EXACT", value: "Organic Search" },
      },
    });
  }

  if (opts.japanOnly) {
    andFilters.push({
      filter: {
        fieldName: "country",
        stringFilter: { matchType: "EXACT", value: "Japan" },
      },
    });
  }

  // 参照スパム除外は source 系 dimension の時のみ API 側で適用
  // （fieldName=sessionSource は sessionSourceMedium レポートでもフィルタ可能）
  if (opts.excludeSpam && SOURCE_LIKE_DIMENSIONS.includes(dimensionName)) {
    andFilters.push({
      notExpression: {
        filter: {
          fieldName: "sessionSource",
          inListFilter: { values: SPAM_REFERRAL_SOURCES },
        },
      },
    });
  }

  // SNS 流入のみ: sessionSource を SNS source 集合（utm-templates.json）に限定
  if (opts.snsOnly) {
    andFilters.push({
      filter: {
        fieldName: "sessionSource",
        inListFilter: { values: getSnsSources() },
      },
    });
  }

  if (andFilters.length === 1) {
    request.dimensionFilter = andFilters[0];
  } else if (andFilters.length > 1) {
    request.dimensionFilter = { andGroup: { expressions: andFilters } };
  }

  // ページ別は全件を URL で数えてから上位を切る（runPageReport）
  const response = dimensionName === 'pagePath' ? await runPageReport(client, request) : (await client.runReport(request))[0];

  const rows = (response.rows || []).slice(0, opts.limit).map((row) => {
    const out = {
      [opts.dimension]: row.dimensionValues?.[0]?.value || "",
    };
    opts.metrics.forEach((m, i) => {
      const raw = row.metricValues?.[i]?.value;
      out[m] = raw !== undefined ? parseFloat(raw) : null;
    });
    return out;
  });

  return {
    meta: {
      startDate,
      endDate,
      dimension: opts.dimension,
      dimensionApiName: dimensionName,
      metrics: opts.metrics,
      eventName: opts.eventName ?? null,
      ...(opts.adsense ? { adsense: true } : {}),
      limit: opts.limit,
      organicOnly: opts.organicOnly,
      snsOnly: opts.snsOnly,
      snsSources: opts.snsOnly ? getSnsSources() : [],
      japanOnly: opts.japanOnly,
      excludeSpam: opts.excludeSpam,
      spamSourcesExcluded:
        opts.excludeSpam && SOURCE_LIKE_DIMENSIONS.includes(dimensionName) ? SPAM_REFERRAL_SOURCES : [],
      propertyId,
      // limit で切った場合に消費側が気づけるよう、API が返す総行数を残す
      rowCount: Number(response.rowCount ?? rows.length),
      truncated: rows.length < Number(response.rowCount ?? rows.length),
    },
    rows,
  };
}

// ── Output ──

function printSummary(data) {
  const { meta, rows } = data;
  console.log(`\n期間: ${meta.startDate} 〜 ${meta.endDate}`);
  console.log(`ディメンション: ${meta.dimension} (${meta.dimensionApiName})`);
  const filters = [];
  if (meta.organicOnly) filters.push("Organic Search のみ");
  if (meta.japanOnly) filters.push("country=Japan");
  if (meta.excludeSpam && meta.spamSourcesExcluded?.length) {
    filters.push(`spam source 除外 (${meta.spamSourcesExcluded.length} 件)`);
  }
  if (filters.length) console.log(`フィルタ: ${filters.join(" / ")}`);
  console.log(`件数: ${rows.length}\n`);

  if (rows.length === 0) {
    console.log("データがありません。");
    return;
  }

  // 合計（累計可能なメトリクスのみ）
  const cumulativeMetrics = ["activeUsers", "sessions", "screenPageViews"];
  const totals = {};
  for (const m of meta.metrics) {
    if (cumulativeMetrics.includes(m)) {
      totals[m] = rows.reduce((acc, r) => acc + (r[m] || 0), 0);
    }
  }
  const totalStr = Object.entries(totals)
    .map(([k, v]) => `${k}: ${v.toLocaleString()}`)
    .join(" / ");
  if (totalStr) console.log(`合計: ${totalStr}\n`);

  // テーブル出力
  const keyWidth = 30;
  const header = [
    "#".padStart(3),
    meta.dimension.padEnd(keyWidth),
    ...meta.metrics.map((m) => m.slice(0, 12).padStart(12)),
  ].join(" | ");
  console.log(header);
  console.log("-".repeat(header.length));

  rows.slice(0, 30).forEach((row, i) => {
    const parts = [
      (i + 1).toString().padStart(3),
      (row[meta.dimension] || "").toString().substring(0, keyWidth).padEnd(keyWidth),
      ...meta.metrics.map((m) => {
        const v = row[m];
        if (v === null || v === undefined) return "-".padStart(12);
        // 割合系は % 表示
        if (m.endsWith("Rate")) return (v * 100).toFixed(1).padStart(11) + "%";
        // 秒数は小数点 1 桁
        if (m.includes("Duration")) return v.toFixed(1).padStart(12);
        return Math.round(v).toLocaleString().padStart(12);
      }),
    ].join(" | ");
    console.log(parts);
  });

  if (rows.length > 30) {
    console.log(`\n... 他 ${rows.length - 30} 件（JSONファイルに全件出力）`);
  }
}

function saveJson(data, opts) {
  const suffix = `${opts.organicOnly ? "-organic" : ""}${opts.snsOnly ? "-sns" : ""}${opts.eventName ? '-note-cta' : ''}${opts.adsense ? '-adsense' : ''}${opts.adsense && opts.dimension === 'page' && opts.days === 28 ? '-28d' : ''}`;
  const { ref } = writeReport(".", reportIdOf("ga4", `${opts.dimension}${suffix}`), data);
  console.log(`\n出力: ${ref}`);
}

// ── Main ──

async function main() {
  const opts = parseArgs();

  // device は読み手がおらず 2026-10 に取得をやめた。main の YAML は deploy まで古い引数を渡し続けるので、何もせず成功で返す
  if (opts.dimension === "device") {
    console.log("[fetch-ga4-data] --dimension device は取得をやめた（読み手がいない）。何もしない");
    return;
  }

  console.log("Google Analytics 4 データ取得中...");

  const { client, propertyId } = getClient();
  const data = await fetchGa4(client, propertyId, opts);

  printSummary(data);
  saveJson(data, opts);
}

main().catch((e) => {
  const code = e.code || e.details?.code;
  if (code === 7 || e.message?.includes("PERMISSION_DENIED")) {
    console.error(
      "Error: アクセス権がありません。\n" +
        "GA4 プロパティでサービスアカウントに閲覧者権限を付与してください。\n" +
        "また Google Analytics Data API がプロジェクトで有効化されているか確認してください。"
    );
  } else if (code === 16 || e.message?.includes("UNAUTHENTICATED")) {
    console.error("Error: 認証に失敗しました。鍵ファイルを確認してください。");
  } else {
    console.error("Error:", e.message);
    if (e.details) console.error("Details:", e.details);
  }
  process.exit(1);
});
