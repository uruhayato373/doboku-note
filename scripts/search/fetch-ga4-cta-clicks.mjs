/**
 * GA4 から収益 CTA クリック（note 有料マガジン / アフィリエイト）をページ別に取得する。
 *
 * AnalyticsProvider のデリゲートリスナー／visible impression observer が発火するイベントを集計する:
 *   - note_cta_click       (event_category: note-magazine)
 *   - note_cta_impression  (event_category: note-magazine)
 *   - affiliate_cta_click  (event_category: affiliate)
 *   - affiliate_cta_impression (event_category: affiliate)
 *   - coconala_cta_impression  (event_category: coconala)
 *
 * GA4 はイベントに pagePath を自動付与するため、カスタムディメンション登録なしで
 * 「eventName × pagePath」の 2 ディメンションレポートが取れる。これが
 * report-monetization-coverage.mts の CTR 分子になる。
 *
 * 使い方:
 *   npm run fetch-ga4-cta-clicks                 # 過去28日（既定・eventName × pagePath）
 *   npm run fetch-ga4-cta-clicks -- --days 7     # 過去7日
 *   npm run fetch-ga4-cta-clicks -- --by-device  # eventName × deviceCategory（モバイル vs PC の CTA クリック）
 *                                                #   → ga4-cta-clicks-by-device-*.json（既定の page 別とは別ファイル・downstream 非破壊）
 *   npm run fetch-ga4-cta-clicks -- --by-label   # eventName × event_label（プログラム/面別＝BuildJob-sidebar 等）
 *                                                #   → ga4-cta-clicks-by-label-*.json。要 GA4 カスタムディメンション
 *                                                #     （イベントスコープ・パラメータ event_label）を先に管理画面で登録。
 *                                                #     未登録なら API がエラー→登録手順を表示して exit 0（CI 非破壊）。
 *   npm run fetch-ga4-cta-clicks -- --by-page    # アフィリエイトだけ。クリックは pagePath × event_label × cta_placement × date、
 *                                                #   表示は日付なしの窓の合計（どのページのどの広告が押されたか。A8 の発生日と突き合わせる）
 *   npm run fetch-ga4-cta-clicks -- --by-product # 商品への送客（product_impression / product_click）を販売先 × 商品 ID × 置き場所で（DN-0947）
 *                                                #   → ga4 レポートの product-referrals。要カスタムディメンション product_destination・product_id・cta_placement。
 *   npm run fetch-ga4-cta-clicks -- --body-links # 本文リンクのクリックを 出発ページ × 行き先 × 置き場所 で取る（ga4.body-links）
 *   npm run fetch-ga4-cta-clicks -- --key-events # pagePath × sessions / keyEvents / sessionKeyEventRate（標準指標）
 *                                                #   → ga4-key-events-by-page-*.json。イベント名では絞らない（キーイベント定義は
 *                                                #     GA4 側＝ga4-admin-desired-state.json）。0 行はサイト全体 0 セッションで異常のため exit 1。
 *
 * 認証は fetch-ga4-data.mjs と同じサービスアカウント鍵（.env.local）。
 * 計測は本番（NODE_ENV=production）でのみ発火するため、デプロイ後に
 * ユーザークリックが蓄積してから値が入る（導入直後は 0 件が正常）。
 *
 * npm run fetch-ga4-cta-clicks -- --by-product — 商品への送客（product_impression / product_click）を販売先 × 販売先の商品 ID × cta_placement で取り、商品（note・Kindle）からサイトへ戻ったセッション（source note/kindle × campaign × term × content）を inbound に入れる。枠 product-referrals。カスタムディメンション未登録は手順を出して exit 0、0 行は awaiting-data（DN-0947）
 *
 * npm run fetch-ga4-cta-clicks -- --by-experiment — 実行中のアフィリ意匠実験（`src/lib/affiliate-experiment.mjs` の ID・2026-10-24 から EXP-043）の案×案件×面×ページ×端末×日を取得。ga4.affiliate-experimentへ保存、既存のevent_labelを使用。0行はawaiting-data、打切り・しきい値制限はexit 1。週次のmeasure-experimentsが台帳へ追記する
 */
import { writeFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";
import { reportIdOf, writeReport } from "../lib/metric-reports.mjs";
import { loadLocalEnv } from "../lib/local-env.mjs";
import { resolveWindow } from "../lib/ga4-snapshot.mjs";
import { ga4FromEnv, japanFilter, runReportAll, runPageReport, isLimited } from "../lib/ga4-client.mjs";
import {
  buildKeyEventsByPageRequest,
  parseKeyEventsByPageRows,
  summarizeKeyEvents,
} from "../lib/ga4-key-events.mjs";
import {
  buildAffiliateByPageRequests,
  buildAffiliateClicksByCountryRequest,
  parseAffiliateClicksByCountry,
  parseAffiliateByPageRows,
  summarizeAffiliateByPage,
} from "../lib/ga4-affiliate-by-page.mjs";
import { buildBodyLinksRequest, parseBodyLinkRows } from "../lib/ga4-body-links.mjs";
import { buildAffiliateExperimentRequest, parseAffiliateExperimentRows, summarizeAffiliateExperiment } from "../lib/affiliate-experiment-report.mjs";
import { parseCliArgs } from "../lib/cli-args.mjs";

loadLocalEnv();

const DEFAULT_DAYS = 28;
const PRODUCT_REFERRAL_EVENTS = ["product_impression", "product_click"];
const EVENT_NAMES = [
  "note_cta_click",
  "note_cta_impression",
  "affiliate_cta_click",
  "affiliate_cta_impression",
  "note_article_click",
  // サイト内回遊（カテゴリ目次・関連記事・次のステップ）。アクセス改善の主要評価指標。
  "internal_nav_click",
  // 回遊カードの表示（2026-11-13・DN-1040）。--by-placement で写真（thumb-photo）と OGP（thumb-ogp）に分かれ、internal_nav_click と割ってクリック率を出す。
  "internal_nav_impression",
  // 記事本文の文字リンクと、ラベルの無いカードのサイト内クリック（DN-1476）。--by-label で移動先、--by-placement で body-text / body-card。
  "body_link_click",
  // キャリア hub / 診断ツールで読者が悩みを選んだイベント（2026-08-21 新設）。
  // これが無いと hub→柱 の遷移が測れず Phase 06 の評価が成立しない。
  "career_need_select",
  // 整理ツールの利用から相談準備までを、広告クリックと分けて確認する。
  "career_tool_result",
  // 同じページの待遇の比較（DN-1498）。比較記事への遷移は career_need_select の placement=treatment-compare、広告は affiliate_cta_click で分かれる。
  "treatment_compare_result",
  "career_checklist_copy",
  "career_checklist_download",
  // ココナラへの送客と、共通仕様書データのダウンロード（加工受託の入口）。
  // AnalyticsProvider が発火しているのに取得しておらず、週次レビューが 0 件と未取得を区別できなかった。
  "coconala_cta_click",
  "standards_data_download",
  // ココナラ CTA の可視 impression（クリック率の分母・2026-09-25 新設）。
  "coconala_cta_impression",
  // 過去問演習の完了（キーイベント）。AnalyticsProvider 外（演習クライアント）から送られる。
  "quiz_complete",
  // 無料ツールの使い始めと、結果まで進んだこと（src/lib/tool-completion.mjs）。差が「途中でやめた・結果が出なかった」。--by-label でツール別
  "tool_start",
  "tool_complete",
  // 実務記事・共通仕様書の章末「業務経験 → 資格」カード（2026-09-25 新設・EXP-012）。
  // --by-label で立場別（orderer / contractor / qualification-map）、--by-placement で面別に分かれる。
  "qualification_bridge_impression",
  "qualification_bridge_click",
  // EXP-081: 本文中の note 案内の新カード／文字の A/B。--by-label で案 × 置き場所 × CTA ラベル（label は EXP-081|案|面|<商品ID>:<面>）
  "note_body_experiment_impression",
  "note_body_experiment_click",
  "note_body_experiment_view",
  "note_body_experiment_end",
  // DN-1437: 道路・土質の冒頭案内の比較（無効の間は 0 行）。--by-label で案 × 科目
  "subject_lead_view",
  "subject_lead_product_click",
  "subject_lead_nav_click",
  // 過去問ページの「解答・解説」を開いた回数（2026-10-02 新設）。--by-label でページ別、--by-placement で問題番号別。
  "answer_reveal",
];

function parseArgs() {
  // --by-device: pagePath の代わりに deviceCategory を 2 つ目の dimension にする（モバイル/PC 別。device 別 sessions は読み手がいないので 2026-10 に取得をやめた）。
  // --by-label: event_label（=data-cta-label＝プログラム/面）を 2 つ目の dimension に。BuildJob-sidebar 等のプログラム×面別クリック内訳（アフィリ EPC 判定の分子）。別ファイル・非破壊。
  // --by-placement: アフィリエイトの可視 impression / click を配置別に取得する（GA4 にイベントスコープの cta_placement カスタムディメンション登録が必要）。
  // --by-page: アフィリエイトの表示・クリックをページ × ラベル × 面（クリックは日付も）で取る。
  // --key-events: イベント別でなく、ページ別のキーイベント率（sessions / keyEvents / sessionKeyEventRate）を取る。
  // 月次窓（--month YYYY-MM）または任意の絶対日付（--start/--end）。既定の --days は「前日を終端とする N 日」で月境界と揃わないため、
  // EPC の分子（A8 は月次でしか出ない）と分母を同じ窓で取れない。DN-0062。--month は 2026-08 → 2026-08-01 〜 2026-08-31（月末日は自動導出）。
  const v = parseCliArgs({
    days: { type: "integer", default: DEFAULT_DAYS },
    month: { type: "string" },
    start: { type: "string", key: "startDate" },
    end: { type: "string", key: "endDate" },
    "no-japan-only": { type: "boolean" },
    "by-device": { type: "boolean" },
    "by-label": { type: "boolean" },
    "by-placement": { type: "boolean" },
    "by-page": { type: "boolean" },
    "body-links": { type: "boolean" },
    "by-experiment": { type: "boolean" },
    "by-product": { type: "boolean" },
    "key-events": { type: "boolean" },
  });
  return {
    days: v.days,
    japanOnly: !v.noJapanOnly,
    byDevice: v.byDevice,
    byLabel: v.byLabel,
    byPlacement: v.byPlacement,
    keyEvents: v.keyEvents,
    byPage: v.byPage,
    bodyLinks: v.bodyLinks,
    byExperiment: v.byExperiment,
    byProduct: v.byProduct,
    month: v.month,
    startDate: v.startDate,
    endDate: v.endDate,
  };
}

async function fetchCtaClicks(client, propertyId, opts) {
  const { startDate, endDate, windowKind } = resolveWindow(opts);

  const andFilters = [
    {
      filter: {
        fieldName: "eventName",
        inListFilter: { values: EVENT_NAMES },
      },
    },
  ];
  if (opts.japanOnly) andFilters.push(japanFilter());

  // event_label は GA4 のイベントスコープ カスタムディメンション（パラメータ event_label）として
  // 管理画面で登録済みの場合のみ customEvent:event_label で取得できる（未登録なら API がエラー）。
  const firstDim = opts.byPlacement
    ? "customEvent:cta_placement"
    : opts.byLabel
    ? "customEvent:event_label"
    : opts.byDevice
      ? "deviceCategory"
      : "pagePath";
  const rowKey = opts.byPlacement
    ? "placement"
    : opts.byLabel
      ? "label"
      : opts.byDevice
        ? "device"
        : "page";
  const request = {
    property: propertyId,
    dateRanges: [{ startDate, endDate }],
    dimensions: [{ name: firstDim }, { name: "eventName" }],
    metrics: [{ name: "eventCount" }],
    dimensionFilter: { andGroup: { expressions: andFilters } },
    orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
  };

  // 全件ページング（旧 limit: 1000 固定は無言で打ち切っていた）
  const report = await (firstDim === "pagePath" ? runPageReport : runReportAll)(client, request);
  const rows = report.rows.map((row) => ({
    [rowKey]: row.dimensionValues?.[0]?.value || "",
    eventName: row.dimensionValues?.[1]?.value || "",
    eventCount: parseInt(row.metricValues?.[0]?.value || "0", 10),
  }));

  return {
    meta: {
      startDate,
      endDate,
      // "month" | "explicit" | "days"。消費側はこれで窓を選ぶ（未設定の既存ファイルは "days" 扱い）。
      windowKind,
      eventNames: EVENT_NAMES,
      japanOnly: opts.japanOnly,
      byDevice: opts.byDevice,
      byLabel: opts.byLabel,
      byPlacement: opts.byPlacement,
      propertyId,
      rowCount: report.rowCount,
      truncated: report.truncated,
    },
    rows,
  };
}

async function fetchKeyEventsByPage(client, propertyId, opts) {
  const { startDate, endDate, windowKind } = resolveWindow(opts);
  const request = buildKeyEventsByPageRequest({
    propertyId,
    startDate,
    endDate,
    japanOnly: opts.japanOnly,
  });
  const report = await runPageReport(client, request);
  const rows = parseKeyEventsByPageRows(report.rows, report.metricHeaders);
  return {
    meta: {
      startDate,
      endDate,
      windowKind,
      mode: "key-events-by-page",
      metrics: request.metrics.map((m) => m.name),
      japanOnly: opts.japanOnly,
      spamExcluded: true,
      propertyId,
      rowCount: report.rowCount,
      truncated: report.truncated,
      limited: isLimited(report.metadata),
    },
    rows,
  };
}

async function mainKeyEvents(client, propertyId, opts, stamp) {
  const data = await fetchKeyEventsByPage(client, propertyId, opts);
  console.log(`\n期間: ${data.meta.startDate} 〜 ${data.meta.endDate}`);
  console.log(`指標: ${data.meta.metrics.join(", ")}（ページ別）`);
  if (data.rows.length === 0) {
    // 取得は成功したのに 1 ページも返らない＝サイト全体 0 セッション。流入がある以上あり得ないので
    // 「計測 0」と扱わず、プロパティ ID・フィルタの異常として検査不成立にする（ファイルは書かない）。
    console.error(
      "[fetch-ga4-cta-clicks] key-events: 取得は成功したが 0 行（全ページ 0 セッション）。プロパティ ID・フィルタを確認。出力しない。",
    );
    process.exitCode = 1;
    return;
  }
  const outPath = writeReport(".", "ga4.key-events-by-page", data, { stamp }).ref;
  const sum = summarizeKeyEvents(data.rows);
  console.log(
    `件数: ${data.rows.length} / 全 ${data.meta.rowCount}${data.meta.truncated ? "（上限で打ち切り）" : ""}` +
      `${data.meta.limited ? "（しきい値/サンプリングあり）" : ""}`,
  );
  console.log(
    `キーイベントありのページ: ${sum.pagesWithKeyEvents} / ${sum.pages}・keyEvents 合計 ${sum.keyEvents}・sessions 延べ ${sum.sessions}`,
  );
  console.log(`出力: ${outPath}`);
}

async function mainAffiliateByPage(client, propertyId, opts, stamp) {
  const { startDate, endDate, windowKind } = resolveWindow(opts);
  const req = buildAffiliateByPageRequests({ propertyId, startDate, endDate, japanOnly: opts.japanOnly });
  const clicks = await runPageReport(client, req.clicks);
  const impressions = await runPageReport(client, req.impressions);
  const byCountry = await runPageReport(client, buildAffiliateClicksByCountryRequest({ propertyId, startDate, endDate }));
  const clicksByCountry = parseAffiliateClicksByCountry(byCountry.rows);
  const rows = parseAffiliateByPageRows(clicks.rows, impressions.rows);
  const data = {
    meta: {
      startDate,
      endDate,
      windowKind,
      mode: "affiliate-by-page",
      japanOnly: opts.japanOnly,
      propertyId,
      rowCount: clicks.rowCount + impressions.rowCount,
      truncated: clicks.truncated || impressions.truncated,
      limited: isLimited(clicks.metadata) || isLimited(impressions.metadata),
      clicksByCountry,
    },
    rows,
  };
  const sum = summarizeAffiliateByPage(rows);
  console.log(`
期間: ${startDate} 〜 ${endDate}（アフィリエイト・ページ × ラベル × 面）`);
  console.log(`件数: ${rows.length} 行 / クリック ${sum.clicks}（${sum.clickPages} ページ）/ 表示 ${sum.impressions}${data.meta.truncated ? "（上限で打ち切り）" : ""}`);
  console.log(`国で絞らないクリック: 日本 ${clicksByCountry.japan} / 日本以外 ${clicksByCountry.other}（${clicksByCountry.countries.slice(0, 5).map((c) => `${c.country} ${c.clicks}`).join("・")}）`);
  if (sum.impressions === 0) {
    // 全サイトで表示 0 は広告が 1 枚も出ていないか取得の異常。0 と記録しない（検査ゼロを PASS と呼ばない）
    console.error("[fetch-ga4-cta-clicks] by-page: 表示が 0 件。広告の計測か取得の異常。出力しない。");
    process.exitCode = 1;
    return;
  }
  const outPath = writeReport(".", "ga4.affiliate-by-page", data, { stamp, allow: ["windowDays"] }).ref;
  console.log(`出力: ${outPath}`);
}

/** 本文リンクのクリック（出発ページ × 行き先）。0 行は計測の異常（サイト全体で毎日押されている）なので出力しない。 */
async function mainBodyLinks(client, propertyId, opts, stamp) {
  const { startDate, endDate, windowKind } = resolveWindow(opts);
  const report = await runPageReport(client, buildBodyLinksRequest({ propertyId, startDate, endDate, japanOnly: opts.japanOnly }));
  const rows = parseBodyLinkRows(report.rows);
  if (rows.length === 0) {
    console.error("[fetch-ga4-cta-clicks] body-links: 0 行。計測か取得の異常。出力しない。");
    process.exitCode = 1;
    return;
  }
  const data = {
    meta: {
      startDate, endDate, windowKind, mode: "body-links", japanOnly: opts.japanOnly, propertyId,
      rowCount: report.rowCount, truncated: report.truncated, limited: isLimited(report.metadata),
    },
    rows,
  };
  const outPath = writeReport(".", "ga4.body-links", data, { stamp }).ref;
  console.log(`本文リンク: ${rows.length} 組 / クリック ${rows.reduce((n, r) => n + r.eventCount, 0)}${report.truncated ? "（上限で打ち切り）" : ""}\n出力: ${outPath}`);
}

/** 商品への送客。行は 販売先 × 商品 ID × 置き場所 × イベント（表示・クリック）。0 行は未デプロイ・未登録なら正常（awaiting-data）。 */
async function mainProductReferrals(client, propertyId, opts, stamp) {
  const { startDate, endDate, windowKind } = resolveWindow(opts);
  const andFilters = [{ filter: { fieldName: "eventName", inListFilter: { values: PRODUCT_REFERRAL_EVENTS } } }];
  if (opts.japanOnly) andFilters.push(japanFilter());
  const report = await runReportAll(client, {
    property: propertyId,
    dateRanges: [{ startDate, endDate }],
    dimensions: ["customEvent:product_destination", "customEvent:product_id", "customEvent:cta_placement", "eventName"].map((name) => ({ name })),
    metrics: [{ name: "eventCount" }],
    dimensionFilter: { andGroup: { expressions: andFilters } },
    orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
  });
  const rows = report.rows.map((row) => {
    const [destination, productId, placement, eventName] = row.dimensionValues.map((d) => d?.value || "");
    return { destination, productId, placement, eventName, eventCount: parseInt(row.metricValues?.[0]?.value || "0", 10) };
  });
  // 逆向き: 商品（note の記事・Kindle の本）からサイトへ戻ったセッション（config/utm-templates.json の _inbound_note・ebook.kindle）。
  // note は utm_term＝記事の note キー、Kindle は utm_campaign＝書籍 ID・utm_content＝置き場所。標準ディメンションなので登録は要らない
  const inboundReport = await runReportAll(client, {
    property: propertyId,
    dateRanges: [{ startDate, endDate }],
    dimensions: ["sessionSource", "sessionMedium", "sessionCampaignName", "sessionManualTerm", "sessionManualAdContent"].map((name) => ({ name })),
    metrics: [{ name: "sessions" }],
    dimensionFilter: { filter: { fieldName: "sessionSource", inListFilter: { values: ["note", "kindle"] } } },
  });
  const inbound = inboundReport.rows.map((row) => {
    const [source, medium, campaign, term, content] = row.dimensionValues.map((d) => d?.value || "");
    return { source, medium, campaign, term, content, sessions: parseInt(row.metricValues?.[0]?.value || "0", 10) };
  });
  const data = {
    meta: { startDate, endDate, windowKind, mode: "product-referrals", eventNames: PRODUCT_REFERRAL_EVENTS, japanOnly: opts.japanOnly, propertyId, rowCount: report.rowCount, truncated: report.truncated, status: rows.length ? "available" : "awaiting-data" },
    rows,
    inbound,
  };
  const out = writeReport(".", "ga4.product-referrals", data, { stamp });
  const sum = (name) => rows.filter((r) => r.eventName === name).reduce((s, r) => s + r.eventCount, 0);
  console.log(`[product-referrals] ${startDate} 〜 ${endDate} / ${rows.length} 行 / 表示 ${sum("product_impression")}・クリック ${sum("product_click")} / ${data.meta.status} / ${out.ref}`);
  console.log(`[product-referrals] 商品からの戻り: note ${inbound.filter((r) => r.source === "note").reduce((s, r) => s + r.sessions, 0)}・kindle ${inbound.filter((r) => r.source === "kindle").reduce((s, r) => s + r.sessions, 0)} セッション`);
  if (data.meta.truncated || inboundReport.truncated) process.exitCode = 1;
}

async function main() {
  const opts = parseArgs();
  const { client, property: propertyId } = ga4FromEnv();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  if (opts.byExperiment) {
    const { startDate, endDate, windowKind } = resolveWindow(opts);
    const response = await runPageReport(client, buildAffiliateExperimentRequest({ propertyId, startDate, endDate, japanOnly: opts.japanOnly }));
    const rows = parseAffiliateExperimentRows(response.rows);
    const data = { meta: { startDate, endDate, windowKind, japanOnly: opts.japanOnly, propertyId, rowCount: response.rowCount, truncated: response.truncated, limited: isLimited(response.metadata), status: rows.length ? "available" : "awaiting-data" }, rows, summary: summarizeAffiliateExperiment(rows) };
    const out = writeReport(".", "ga4.affiliate-experiment", data, { stamp });
    console.log(`[affiliate-experiment] API ${response.rowCount} 行 / 実集計 ${rows.length} 行 / ${data.meta.status} / ${out.ref}`);
    console.log(JSON.stringify(data.summary));
    if (data.meta.truncated || data.meta.limited) process.exitCode = 1;
    return;
  }
  if (opts.byProduct) {
    await mainProductReferrals(client, propertyId, opts, stamp);
    return;
  }
  if (opts.keyEvents) {
    await mainKeyEvents(client, propertyId, opts, stamp);
    return;
  }
  if (opts.bodyLinks) {
    await mainBodyLinks(client, propertyId, opts, stamp);
    return;
  }
  if (opts.byPage) {
    await mainAffiliateByPage(client, propertyId, opts, stamp);
    return;
  }
  const data = await fetchCtaClicks(client, propertyId, opts);

  const variant = opts.byPlacement
    ? "-by-placement"
    : opts.byLabel
      ? "-by-label"
      : opts.byDevice
        ? "-by-device"
        : "";
  const outPath = writeReport(".", reportIdOf("ga4", `cta-clicks${variant}`), data, { stamp }).ref;

  console.log(`\n期間: ${data.meta.startDate} 〜 ${data.meta.endDate}`);
  console.log(`イベント: ${EVENT_NAMES.join(", ")}`);
  console.log(`件数: ${data.rows.length} / 全 ${data.meta.rowCount}${data.meta.truncated ? "（上限で打ち切り）" : ""}`);
  if (data.rows.length === 0) {
    console.log(
      "（0 件。導入直後・未デプロイ・本番クリック未蓄積のいずれかなら正常）",
    );
  } else {
    const total = data.rows.reduce((s, r) => s + r.eventCount, 0);
    const note = data.rows
      .filter((r) => r.eventName === "note_cta_click")
      .reduce((s, r) => s + r.eventCount, 0);
    const noteImpressions = data.rows
      .filter((r) => r.eventName === "note_cta_impression")
      .reduce((s, r) => s + r.eventCount, 0);
    const affiliateImpressions = data.rows
      .filter((r) => r.eventName === "affiliate_cta_impression")
      .reduce((s, r) => s + r.eventCount, 0);
    const coconalaImpressions = data.rows
      .filter((r) => r.eventName === "coconala_cta_impression")
      .reduce((s, r) => s + r.eventCount, 0);
    console.log(
      `合計イベント: ${total}（note click ${note} / note impression ${noteImpressions} / affiliate impression ${affiliateImpressions} / coconala impression ${coconalaImpressions}）`,
    );
  }
  console.log(`出力: ${outPath}`);
}

main().catch((e) => {
  // --by-label はカスタムディメンション未登録だと GA4 が「customEvent:event_label」不明で失敗する。
  // その場合は登録手順を示して exit 0（CI の他 step を止めない・continue-on-error 前提だが明示）。
  const msg = String(e?.message || e);
  // カスタムディメンション未登録の救済は by-label / by-placement だけ。標準指標の --key-events の失敗は exit 1。
  if (!process.argv.includes("--key-events") && !process.argv.includes("--by-experiment") && /customEvent:(event_label|cta_placement|product_destination|product_id)|not.*valid.*dimension|did not match/i.test(msg)) {
    const parameter = process.argv.includes("--by-product") ? "product_destination・product_id・cta_placement" : process.argv.includes("--by-placement") ? "cta_placement" : process.argv.includes("--by-page") ? "event_label・cta_placement" : "event_label";
    console.warn(
      `[fetch-ga4-cta-clicks] ${parameter} は GA4 カスタムディメンション未登録のためスキップ。\n` +
        "  GA4 管理画面 → 管理 → データ表示 → カスタム定義 → カスタムディメンション作成:\n" +
        `    範囲=イベント / イベントパラメータ=${parameter} / 表示名=${parameter}\n` +
        "  登録後 最大 48h で反映し、以降の by-label 取得が有効になる（登録前データは遡及不可）。",
    );
    process.exit(0);
  }
  console.error(e);
  process.exit(1);
});
