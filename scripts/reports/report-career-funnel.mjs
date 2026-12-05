/**
 * report-career-funnel.mjs — キャリア（転職アフィリエイト）ファネルの基線レポート。
 *
 * なぜ別スクリプトか: `report-buildjob-affiliate` は「案件（BuildJob / 建設JOBs）別の EPC」を見る。
 *   こちらは「記事単位の棚卸し」と「流入→回遊→CTA→成果のどこが詰まっているか」を見る。責務が
 *   直交するので複製ではなく併設し、窓の解決だけ `lib/ga4-snapshot.mjs` と同じ規約を踏襲する。
 *
 * 設計上の約束:
 *   - 外部 API を叩かない。ローカル/CI が取得済みの JSON だけを入力にする（会社 PC はプロキシで外部遮断）。
 *   - **GA4 と GSC の窓は一致しない**（GA4 = 直近 28 日 / GSC = 3 日遅れの 28 日）。同じ比率へ混ぜず、
 *     出所ごとに窓を明示する。窓が違うこと自体は異常ではないので WARN 止まり。
 *   - 検査ゼロを PASS と呼ばない（CLAUDE.md §9）: 入力ファイル・career 記事数・突合できた行数を必ず出す。
 *     career 記事 0 件や主要入力の全欠は exit 2（検査不成立）。
 *
 * Usage:
 *   node scripts/reports/report-career-funnel.mjs            レポート生成（latest を上書き）
 *   node scripts/reports/report-career-funnel.mjs --freeze   基線を固定名で凍結（Phase 06 の比較対象）
 *                                                    既存があれば中止。撮り直しは --refreeze
 *   node scripts/reports/report-career-funnel.mjs --json     機械可読（stdout は JSON だけ）
 *
 * exit: 0 生成成功 / 2 検査不成立
 *
 * 設定（語彙・柱の分類規則）: config/career-funnel.json
 * 方針の真実源: .claude/knowledge/reference/affiliate-operations.md「キャリアの計測は 2 つの窓を混ぜない」
 * 評価サイクル: data/business/experiments.json の EXP-008（凍結した基線と deploy+28 日で比較する）
 *
 * npm run report-career-funnel — キャリアファネル（流入→回遊→CTA→成果）→data/analysis/career-funnel.{json,md}（fetch-metrics が週次で生成・GA4 の窓は配置別の 28 日窓・配置の名前と撤去は config/cta-placements.json。`--freeze` で基線凍結＝**既存があれば exit 1 で中止**し latest も書かない。撮り直しは `--refreeze`。`--json`・`--check` は書かずに完走だけ＝quality-audit ci。GA4 と GSC は窓が違うので出所を跨いで割らない）
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { datasetPath, freshnessDays, latestFile } from "../lib/datasets.mjs";
import { latestReportRef, readJsonOrReport } from "../lib/metric-reports.mjs";
import { REFERRER_FULL_SINCE, resultsFromReportLog } from "../lib/a8-report-csv.mjs";
import { readLabelProgramMap } from "../lib/affiliate-labels.mjs";
import { publicPathFromSlug, slugFromKey } from "../lib/url-normalization.mjs";
import { matchesPage } from "../../src/lib/affiliate-placement-core.mjs";
import { escapeRegExp } from '../lib/regexp-escape.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';
import { listFiles } from "../lib/fs-walk.mjs";
import { foldFragmentRows } from "../lib/gsc-fragment-fold.mjs";

const CONFIG = join(ROOT, datasetPath("config.career-funnel"));
const SITE_DIR = join(ROOT, "content/site");
const NOTE_DIR = join(ROOT, "content/note");

const readReportJson = (p) => readJsonOrReport(ROOT, p);
const toPosix = (p) => p.split("\\").join("/");
/** リポジトリ相対のパス。既に相対（GA4・GSC の「ファイル#枠」の参照など）ならそのまま返す（先頭を切ると 2026-10-02 以降の参照が「son#…」に壊れていた） */
const relative = (p) => {
  const posix = toPosix(p);
  const root = toPosix(ROOT);
  return posix.startsWith(`${root}/`) ? posix.slice(root.length + 1) : posix;
};

/** 種類の最新レポートの参照（「ファイル#枠」）。GA4・GSC は日ごとの 1 ファイルに入っている */
export const latestSnapshot = (id, opts) => latestReportRef(ROOT, id, opts);

// ---- 純関数（テストから使う）------------------------------------------------

/** slug を 5 本の柱へ分類する。配列順の first-match-wins。当たらなければ unclassified。 */
export function classifyPillar(slug, pillarRules) {
  for (const rule of pillarRules) {
    if (rule.slugPatterns.some((p) => slug.includes(p))) return rule.pillar;
  }
  return "unclassified";
}

/** query が高意図語彙を含むか。 */
export function isHighIntentQuery(query, terms) {
  return terms.some((t) => query.includes(t));
}

/**
 * GA4 と GSC の窓を比較する。**一致しないのが通常**（取得元の遅延が違う）なので不一致は WARN。
 * 片方でも欠けたら usable:false。
 */
export function checkWindows(ga4Meta, gscMeta) {
  const ga4 = ga4Meta ? { start: ga4Meta.startDate, end: ga4Meta.endDate } : null;
  const gsc = gscMeta ? { start: gscMeta.startDate, end: gscMeta.endDate } : null;
  const aligned = Boolean(ga4 && gsc && ga4.start === gsc.start && ga4.end === gsc.end);
  return { ga4, gsc, aligned, usable: Boolean(ga4 && gsc) };
}

/** 窓の終端が何日前かを返す（鮮度警告用）。解釈できなければ null。 */
export function stalenessDays(endDate, now) {
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(end)) return null;
  return Math.floor((now - end) / 86400000);
}

/** イベント行を Map<dimValue, {impressions, clicks}> へ畳む。実際に畳めた行数も返す。 */
export function foldEvents(rows, dimKey, { impressionEvent, clickEvent }) {
  const out = new Map();
  let matched = 0;
  for (const r of rows) {
    const key = r[dimKey];
    if (key == null) continue;
    if (r.eventName !== impressionEvent && r.eventName !== clickEvent) continue;
    matched += 1;
    const cur = out.get(key) ?? { impressions: 0, clicks: 0 };
    if (r.eventName === impressionEvent) cur.impressions += r.eventCount ?? 0;
    else cur.clicks += r.eventCount ?? 0;
    out.set(key, cur);
  }
  return { map: out, matched };
}

/**
 * `(not set)` の原因を切り分ける。
 *
 *   (a) 窓の始端が**カスタムディメンションの作成日より前** → GA4 は遡及しないので (not set) が出る。仕様。
 *   (b) 窓が全て作成日以降なのに (not set) がある → 本当に label/placement を出していない面がある。
 *
 * 2026-08-21 に (a) を (b) と読み違えた（cta_placement 作成 2026-07-25 / 窓の始端 07-16）ため、
 * 目視でなく機械で判定する。
 */
export function classifyNotSet({ windowStart, registeredAt }) {
  if (!registeredAt) return { kind: "unknown", preRegistrationDays: 0 };
  if (windowStart >= registeredAt) return { kind: "wiring-gap", preRegistrationDays: 0 };
  const days = Math.round((Date.parse(registeredAt) - Date.parse(windowStart)) / 86400000);
  return { kind: "pre-registration", preRegistrationDays: days };
}

/**
 * afb の成果の最新（data/afb/outcomes/・fetch-afb-outcomes.mjs の出力・records は conversionId で重複排除済み）から
 * 状態別件数を数える。ファイルが無い（未取得）と records が空（取得できたが 0 件）を区別するため、
 * 呼び出し側は afb が null かどうかで判定し、これは非 null のときだけ呼ぶ。
 */
export function summarizeAfb(afb) {
  const counts = { pending: 0, approved: 0, rejected: 0 };
  for (const r of afb?.records ?? []) {
    if (counts[r.status] != null) counts[r.status] += 1;
  }
  return counts;
}

/** A8 レコード配列を合算する。 */
const DAY_MS = 86400000;

/**
 * 配置ルール（config/affiliate-placements.json）を GA4 の配置別の窓と A8 の月×案件へ結ぶ（ルール単位の結果）。
 * ページ別（ga4.affiliate-by-page）が無い窓のフォールバック。ある窓は attributeByPage がルールを一意に決める。
 *
 * GA4 の配置別（cta_placement）には案件・ページの次元が無いので、数字は「面 × 窓」の合計しか取れない。
 * - 同じ窓に同じ面のルールが他にもあれば sharedWith に並べる（その面の数字はそれらの合計で、このルールだけには分けられない）
 * - ルールの期間が窓の一部だけなら coveredDays < windowDays（窓の残りの日の数字も混ざる）
 * A8 は面を分けられない（scope: program）。窓と半分以上重なる月のその案件の合計。
 * @param {object[]} rules 配置ルール
 * @param {{start: string, end: string}|null} win GA4 の窓（JST の日付・両端含む）
 * @param {Map<string, {impressions: number, clicks: number}>} byPlacement
 * @param {{month: string, program: string, conversions?: number, approved?: number, revenueYen?: number}[]} a8Records
 */
export function joinRulesToWindow(rules, win, byPlacement, a8Records) {
  if (!win) return [];
  const winStart = Date.parse(`${win.start}T00:00:00+09:00`);
  const winEnd = Date.parse(`${win.end}T00:00:00+09:00`) + DAY_MS;
  const windowDays = Math.round((winEnd - winStart) / DAY_MS);
  const active = rules
    .map((r) => {
      const from = Math.max(Date.parse(r.period.from), winStart);
      const until = Math.min(r.period.until ? Date.parse(r.period.until) : Infinity, winEnd);
      return { r, days: until > from ? Math.round((until - from) / DAY_MS) : 0 };
    })
    .filter((x) => x.days > 0);
  const months = monthsHalfInWindow(win);
  return active.map(({ r, days }) => {
    const g = byPlacement.get(r.slot) ?? { impressions: 0, clicks: 0 };
    const a8Rows = a8Records.filter((x) => x.program === r.program && months.includes(x.month));
    return {
      ruleId: r.id,
      program: r.program,
      slot: r.slot,
      experiment: r.experiment ?? null,
      from: r.period.from,
      until: r.period.until,
      ga4: {
        source: 'placement',
        coveredDays: days,
        windowDays,
        impressions: g.impressions,
        clicks: g.clicks,
        impressionsShared: 0,
        clicksShared: 0,
        ctr: g.impressions ? g.clicks / g.impressions : null,
        sharedWith: active.filter((x) => x.r.slot === r.slot && x.r.id !== r.id).map((x) => x.r.id),
      },
      a8: a8Of(a8Rows),
    };
  });
}

/**
 * GA4 のページパス → 配置ルールの照合に使うページの文脈（affiliate-placement-core の matchesPage が読む形）。
 * 記事は doc-meta-index のカテゴリとキャリア記事か、資格トップ・実務トップはカテゴリ、ツールは tool、公的基準の章は standards・章以外は standards-list、トピックは topic、法令の一覧は laws-list（各法令の解説は doc）、サイト内検索は search、トップは home。分からないページは null。
 * @param {string} path GA4 の pagePath
 * @param {{docs: Record<string, {category?: string, tags?: string[]}>}} index doc-meta-index
 * @param {(path: string) => string|null} slugOf 公開パス → 記事 slug（scripts/lib/url-normalization.mjs の slugFromKey）
 */
export function pageContextOf(path, index, slugOf) {
  const slug = slugOf(path);
  const meta = slug ? index.docs?.[slug] : null;
  if (meta) return { pageKind: "doc", category: meta.category ?? null, isCareerDoc: (meta.tags ?? []).includes("career") };
  const p = path.replace(/[?#].*$/, "").replace(/\/+$/, "") || "/";
  const exam = /^\/exam\/([^/]+)$/.exec(p);
  if (exam) return { pageKind: "category", category: exam[1], isCareerDoc: false };
  if (p === "/practice") return { pageKind: "category", category: "civil-practice", isCareerDoc: false };
  if (p.startsWith("/tools/")) return { pageKind: "tool", category: null, isCareerDoc: false };
  if (/^\/standards\/[^/]+\/[^/]+\/(chapters\/|\d+-\d+)/.test(p)) return { pageKind: "standards", category: null, isCareerDoc: false };
  if (p === "/standards" || p.startsWith("/standards/")) return { pageKind: "standards-list", category: null, isCareerDoc: false };
  if (p === "/topics" || p.startsWith("/topics/")) return { pageKind: "topic", category: null, isCareerDoc: false };
  if (p === "/laws") return { pageKind: "laws-list", category: null, isCareerDoc: false };
  if (p === "/search") return { pageKind: "search", category: null, isCareerDoc: false };
  if (p === "/tools") return { pageKind: "tool", category: null, isCareerDoc: false };
  if (p === "/") return { pageKind: "home", category: null, isCareerDoc: false };
  return null;
}

const jstDayStart = (d) => Date.parse(`${d}T00:00:00+09:00`);

/**
 * A8 の成果別（report-log の conversions・1 成果 1 行）を、クリックしたページと案件で配置ルールへ寄せる（2026-10-07〜）。
 * A8 はページまでしか分からず面は分からないので、そのページ・案件・クリック時刻で有効だったルールを候補として全部並べる
 * （1 つなら面まで決まる）。page が null（ページの URL を渡す前のクリック）は候補を出さない。
 * @param {object[]} conversions
 * @param {object[]} rules 配置ルール
 * @param {(path: string) => object|null} pageCtx
 * @param {{matchesPage: Function}} core
 */
export function attributeConversions(conversions, rules, pageCtx, { matchesPage }) {
  return (conversions ?? [])
    .map((c) => {
      const ctx = c.page ? pageCtx(c.page) : null;
      const at = Date.parse(c.clickedAt);
      const candidates = ctx
        ? rules.filter((r) => r.program === c.program && matchesPage(r, ctx) && Date.parse(r.period.from) <= at && (!r.period.until || Date.parse(r.period.until) > at)).map((r) => ({ ruleId: r.id, slot: r.slot }))
        : [];
      return {
        clickedAt: c.clickedAt,
        program: c.program,
        status: c.status,
        grossRevenueYen: c.grossRevenueYen,
        revenueYen: c.revenueYen,
        device: c.device,
        site: c.site,
        page: c.page,
        pageKnown: c.page != null,
        candidates,
        ruleId: candidates.length === 1 ? candidates[0].ruleId : null,
      };
    })
    .sort((x, y) => y.clickedAt.localeCompare(x.clickedAt));
}

/**
 * GA4 のページ × ラベル × 面（クリックは日付も）を配置ルールへ割り当てる（ルール単位の結果・2026-10-07〜）。
 *
 * ページの文脈・面・ラベルの案件・日付でルールが 1 つに決まる（同じ面・期間・対象が重なるルールは型と検査が止めている）。
 * 決まらないのは、窓の中でルールを閉じて開き直したページの表示（表示は窓の合計で日付が無い）と、境界の日のクリックだけ。
 * それは推測で分けず、両方のルールの *Shared に入れて sharedWith に並べる。どのルールにも当たらない行は unattributed へ。
 * A8 は面を分けられない（scope: program）。窓と半分以上重なる月のその案件の合計（joinRulesToWindow と同じ）。
 * @param {object[]} rules 配置ルール
 * @param {{start: string, end: string}} win ページ別の窓（JST の日付・両端含む）
 * @param {{page: string, label: string, placement: string, date: string|null, eventName: string, eventCount: number}[]} rows
 * @param {(path: string) => object|null} pageCtx pageContextOf を束ねたもの
 * @param {Map<string, string>} labelProgram ラベル → 案件 id
 * @param {object[]} a8Records
 * @param {{matchesPage: Function}} core
 */
export function attributeByPage(rules, win, rows, pageCtx, labelProgram, a8Records, { matchesPage }) {
  const winStart = jstDayStart(win.start);
  const winEnd = jstDayStart(win.end) + DAY_MS;
  const span = (r) => [Math.max(Date.parse(r.period.from), winStart), Math.min(r.period.until ? Date.parse(r.period.until) : Infinity, winEnd)];
  const inWindow = rules.filter((r) => {
    const [a, b] = span(r);
    return b > a;
  });
  const byRule = new Map(inWindow.map((r) => [r.id, { impressions: 0, clicks: 0, impressionsShared: 0, clicksShared: 0, sharedWith: new Set() }]));
  const unattributed = new Map();
  const clickLog = [];
  for (const row of rows) {
    const isClick = row.eventName === "affiliate_cta_click";
    const ctx = pageCtx(row.page);
    const program = labelProgram.get(row.label) ?? null;
    let hits = ctx && program ? inWindow.filter((r) => r.slot === row.placement && r.program === program && matchesPage(r, ctx)) : [];
    if (isClick && row.date) {
      // その日のどこかで有効だったルール（境界の日は 2 つ当たりうる）
      const d0 = jstDayStart(row.date);
      hits = hits.filter((r) => Date.parse(r.period.from) < d0 + DAY_MS && (!r.period.until || Date.parse(r.period.until) > d0));
    }
    if (isClick) clickLog.push({ date: row.date, page: row.page, label: row.label, placement: row.placement, program, ruleId: hits.length === 1 ? hits[0].id : null, clicks: row.eventCount });
    if (hits.length === 0) {
      const key = `${row.page}\u0000${row.label}\u0000${row.placement}`;
      const u = unattributed.get(key) ?? { page: row.page, label: row.label, placement: row.placement, impressions: 0, clicks: 0 };
      u[isClick ? "clicks" : "impressions"] += row.eventCount;
      unattributed.set(key, u);
      continue;
    }
    for (const r of hits) {
      const e = byRule.get(r.id);
      if (hits.length === 1) e[isClick ? "clicks" : "impressions"] += row.eventCount;
      else {
        e[isClick ? "clicksShared" : "impressionsShared"] += row.eventCount;
        for (const o of hits) if (o.id !== r.id) e.sharedWith.add(o.id);
      }
    }
  }
  const windowDays = Math.round((winEnd - winStart) / DAY_MS);
  const months = monthsHalfInWindow(win);
  const unat = [...unattributed.values()];
  return {
    window: { start: win.start, end: win.end },
    byRule: inWindow.map((r) => {
      const [a, b] = span(r);
      const e = byRule.get(r.id);
      const a8Rows = a8Records.filter((x) => x.program === r.program && months.includes(x.month));
      return {
        ruleId: r.id,
        program: r.program,
        slot: r.slot,
        experiment: r.experiment ?? null,
        from: r.period.from,
        until: r.period.until,
        ga4: {
          source: "page",
          coveredDays: Math.round((b - a) / DAY_MS),
          windowDays,
          impressions: e.impressions,
          clicks: e.clicks,
          impressionsShared: e.impressionsShared,
          clicksShared: e.clicksShared,
          ctr: e.impressions && !e.impressionsShared && !e.clicksShared ? e.clicks / e.impressions : null,
          sharedWith: [...e.sharedWith].sort(),
        },
        a8: a8Of(a8Rows),
      };
    }),
    unattributed: {
      impressions: unat.reduce((s, u) => s + u.impressions, 0),
      clicks: unat.reduce((s, u) => s + u.clicks, 0),
      top: unat.sort((x, y) => y.clicks - x.clicks || y.impressions - x.impressions).slice(0, 10),
    },
    clickLog: clickLog.sort((x, y) => (y.date ?? "").localeCompare(x.date ?? "") || x.page.localeCompare(y.page)),
  };
}

/** A8 は月単位。窓と半分以上重なる月だけを数える（28 日窓の端の 1 日で翌月の成果を丸ごと拾わない） */
function monthsHalfInWindow(win) {
  const winStart = jstDayStart(win.start);
  const winEnd = jstDayStart(win.end) + DAY_MS;
  const months = [];
  for (let m = win.start.slice(0, 7); m <= win.end.slice(0, 7); ) {
    const [y, mo] = m.split("-").map(Number);
    const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
    const mStart = Date.parse(`${m}-01T00:00:00+09:00`);
    const mEnd = Date.parse(`${next}-01T00:00:00+09:00`);
    if ((Math.min(mEnd, winEnd) - Math.max(mStart, winStart)) * 2 >= mEnd - mStart) months.push(m);
    m = next;
  }
  return months;
}

const a8Of = (rows) => ({
  scope: "program",
  months: [...new Set(rows.map((x) => x.month))].sort(),
  conversions: rows.reduce((a, x) => a + (x.conversions ?? 0), 0),
  approved: rows.reduce((a, x) => a + (x.approved ?? 0), 0),
  revenueYen: rows.reduce((a, x) => a + (x.revenueYen ?? 0), 0),
});

export function sumA8(rows) {
  return rows.reduce(
    (acc, r) => ({
      clicks: acc.clicks + (r.clicks ?? 0),
      conversions: acc.conversions + (r.conversions ?? 0),
      approved: acc.approved + (r.approved ?? 0),
      revenueYen: acc.revenueYen + (r.revenueYen ?? 0),
    }),
    { clicks: 0, conversions: 0, approved: 0, revenueYen: 0 },
  );
}

// ---- 収集 -------------------------------------------------------------------

function collectCareerDocs(cfg) {
  const index = readReportJson(join(ROOT, "src/config/doc-meta-index.json"));
  const docs = [];
  for (const [slug, m] of Object.entries(index.docs)) {
    if (!(m.tags ?? []).includes("career")) continue;
    docs.push({
      slug,
      category: m.category,
      title: m.shortTitle || m.title,
      published: m.published !== false,
      reviewStatus: m.reviewStatus ?? null,
      group: m.group ?? null,
      pillar: classifyPillar(slug, cfg.pillarRules),
    });
  }
  docs.sort((a, b) => a.slug.localeCompare(b.slug));
  return { docs, indexTotal: Object.keys(index.docs).length };
}

/**
 * MDX 以外に内部リンクを持つソース。
 *
 * 2026-08-21 に hub の「悩みから選ぶ」表を `<CareerNeedPicker />` へ置き換えた結果、
 * hub → 5 柱のリンクが MDX から消えて **TS 設定側へ移った**。MDX だけを走査すると
 * 「hub が柱へ繋がっていない」と誤って報告されるため、ここも数える。
 */
const EXTRA_LINK_SOURCES = ["src/config/career-pathways.ts"];

/** content/site の全 MDX を読み、career slug への literal 内部リンクと CareerAffiliate 出現を数える。 */
function scanSiteSources(careerSlugs) {
  const files = listFiles(SITE_DIR, { ext: ".mdx" });

  const inboundLinks = new Map(careerSlugs.map((s) => [s, 0]));
  const affiliateBySlug = new Map(careerSlugs.map((s) => [s, { careerAffiliate: 0, placements: [] }]));
  const slugOfFile = new Map();
  // 内部リンクは旧 /docs/<slug> と正規の公開パス（/exam/…）の両方で張られる。2026-08-22 の URL 移行後は後者が主で、
  // /docs/ だけ数えると被リンク 0 に見える（2026-10-11 に 22/45 本が「被リンク 0」と誤報告された）
  const linkPatterns = careerLinkPatterns(careerSlugs);

  for (const f of files) {
    const parts = relative(f).split("/"); // content/site/{category}/{...}
    const category = parts[2];
    const tail = parts.slice(3).join("/");
    const name = tail.endsWith("/article.mdx")
      ? tail.slice(0, -"/article.mdx".length)
      : tail.slice(0, -".mdx".length);
    slugOfFile.set(f, `${category}-${name}`);
  }

  for (const f of files) {
    const src = readFileSync(f, "utf8");
    const self = slugOfFile.get(f);
    for (const slug of careerSlugs) {
      if (slug === self) continue;
      const hits = countLinkHits(src, linkPatterns.get(slug));
      if (hits > 0) inboundLinks.set(slug, inboundLinks.get(slug) + hits);
    }
    if (self && affiliateBySlug.has(self)) {
      const entry = affiliateBySlug.get(self);
      entry.careerAffiliate = src.split("<CareerAffiliate").length - 1;
      for (const m of src.matchAll(/placement=\{?["']([a-z-]+)["']\}?/g)) entry.placements.push(m[1]);
    }
  }
  // MDX の外にあるリンク源（TS 設定など）。どのファイルから来たかは区別せず本数だけ足す。
  let extraScanned = 0;
  for (const rel of EXTRA_LINK_SOURCES) {
    const abs = join(ROOT, rel);
    if (!existsSync(abs)) continue;
    extraScanned += 1;
    const src = readFileSync(abs, "utf8");
    for (const slug of careerSlugs) {
      const hits = countLinkHits(src, linkPatterns.get(slug));
      if (hits > 0) inboundLinks.set(slug, inboundLinks.get(slug) + hits);
    }
  }

  return { inboundLinks, affiliateBySlug, siteFiles: files.length, extraScanned };
}

/**
 * career slug ごとの「本文に書かれうるリンク文字列」。旧 /docs/<slug> と正規公開パス（publicPathFromSlug）。
 * 公開パスは末尾に区切り（` ` ` ) ` ` " ` ` ' ` ` # ` ` ? ` 行末）が続くときだけ数え、
 * `/exam/x/guide/salary` が `/exam/x/guide/salary-up` に誤って当たらないようにする。
 * @param {string[]} careerSlugs
 * @returns {Map<string, { legacy: string, canonical: string|null }>}
 */
export function careerLinkPatterns(careerSlugs) {
  return new Map(careerSlugs.map((slug) => [slug, { legacy: `/docs/${slug}`, canonical: publicPathFromSlug(slug) }]));
}

/** 本文中のリンク出現数（旧 URL＋正規 URL）。境界を見るので前方一致の別記事は数えない。 */
export function countLinkHits(src, pattern) {
  if (!pattern) return 0;
  const bounded = (p) => new RegExp(escapeRegExp(p) + "(?=[\\s)\"'#?]|$)", "g");
  let n = (src.match(bounded(pattern.legacy)) ?? []).length;
  if (pattern.canonical) n += (src.match(bounded(pattern.canonical)) ?? []).length;
  return n;
}

function collectNoteCareer(cfg) {
  const out = [];
  const field = (head, key) => {
    const m = new RegExp(`^${key}:\\s*"?([^"\\r\\n]+)"?`, "m").exec(head);
    return m ? m[1].trim() : null;
  };
  // 型別ファイル（article-*.md）を落とさない（CLAUDE.md §9）
  for (const p of listFiles(NOTE_DIR, { match: (_path, name) => /^article(-[^/\\]+)?\.md$/.test(name) })) {
    const head = readFileSync(p, "utf8").slice(0, 2000);
    const utm = field(head, "utmCampaign");
    if (!utm || !utm.startsWith(cfg.noteUtmPrefix)) continue;
    out.push({
      path: relative(p),
      utmCampaign: utm,
      noteId: field(head, "noteId"),
      noteUrl: field(head, "noteUrl"),
      noteStatus: field(head, "noteStatus"),
      notePricing: field(head, "notePricing"),
    });
  }
  out.sort((a, b) => a.utmCampaign.localeCompare(b.utmCampaign));
  return out;
}

// ---- 本体 -------------------------------------------------------------------

function main() {
  const jsonOut = process.argv.includes("--json");
  const freeze = process.argv.includes("--freeze");
  const checkOnly = process.argv.includes("--check"); // 成果物を書かずに完走だけ確認（quality-audit ci 用・DN-0253）
  const say = jsonOut ? console.error : console.log;
  const warnings = [];

  const cfg = readReportJson(CONFIG);

  const inputs = {
    // by-label は同じ日に 28 日窓と暦月の 2 枠がある。配置別（28 日窓）と並べるので 28 日窓を選ぶ（暦月の方が後に書かれて先頭に来る）
    ga4Label: latestSnapshot("ga4.cta-clicks-by-label", { windowKind: "days" }),
    ga4Placement: latestSnapshot("ga4.cta-clicks-by-placement"),
    ga4ByPage: latestSnapshot("ga4.affiliate-by-page"),
    ga4Device: latestSnapshot("ga4.cta-clicks-by-device"),
    ga4Page: latestSnapshot("ga4.page"),
    gscPageQuery: latestSnapshot("gsc.page-query"),
    a8: existsSync(join(ROOT, datasetPath("a8.report-log"))) ? join(ROOT, datasetPath("a8.report-log")) : null,
    afb: latestFile(ROOT, "afb.outcomes") ? join(ROOT, latestFile(ROOT, "afb.outcomes")) : null,
  };
  const missing = Object.entries(inputs)
    .filter(([, v]) => !v)
    .map(([k]) => k);
  if (missing.length) {
    warnings.push(`入力欠落 ${missing.length} 件: ${missing.join(", ")}（CI の fetch-metrics 供給を確認する）`);
  }
  if (!inputs.ga4Label || !inputs.gscPageQuery) {
    console.error("✗ 検査不成立: GA4 by-label と GSC page-query が揃わないとファネルを描けない");
    process.exit(2);
  }

  const ga4Label = readReportJson(inputs.ga4Label);
  const ga4Placement = inputs.ga4Placement ? readReportJson(inputs.ga4Placement) : { meta: null, rows: [] };
  const ga4Page = inputs.ga4Page ? readReportJson(inputs.ga4Page) : { meta: null, rows: [] };
  const ga4ByPage = inputs.ga4ByPage ? readReportJson(inputs.ga4ByPage) : null;
  const gscPageQuery = readReportJson(inputs.gscPageQuery);
  const a8 = { records: inputs.a8 ? resultsFromReportLog(readReportJson(inputs.a8)) : [] }; // 月×案件は report-log の単月の期間から導く
  const afb = inputs.afb ? readReportJson(inputs.afb) : null;

  // GA4 の窓は配置別の窓（管理画面が配置別の表と並べて出す）。ラベル別の窓が違えば WARN（同じ run で取るので普通は一致する）
  const windows = checkWindows(ga4Placement.meta ?? ga4Label.meta, gscPageQuery.meta);
  if (ga4Placement.meta && ga4Label.meta && (ga4Placement.meta.startDate !== ga4Label.meta.startDate || ga4Placement.meta.endDate !== ga4Label.meta.endDate)) {
    warnings.push(
      `GA4 のラベル別（${ga4Label.meta.startDate}〜${ga4Label.meta.endDate}）と配置別（${ga4Placement.meta.startDate}〜${ga4Placement.meta.endDate}）の窓が違う。ラベル別の数字を配置別と並べて割らない`,
    );
  }
  if (!windows.aligned) {
    warnings.push(
      `窓が不一致（GA4 ${windows.ga4.start}〜${windows.ga4.end} / GSC ${windows.gsc.start}〜${windows.gsc.end}）。` +
        "取得元の遅延差なので異常ではないが、出所を跨いで CTR/EPC を割らないこと",
    );
  }
  const stale = stalenessDays(windows.ga4.end, Date.now());
  if (stale != null && stale > freshnessDays("ga4.reports", "warnDays")) { // 台帳 ga4.reports の freshness.warnDays
    warnings.push(`GA4 の窓の終端が ${stale} 日前。計測 CI の供給停止を疑う（fetch-metrics の直近 run を見る）`);
  }

  // --- 記事台帳 ---
  const { docs, indexTotal } = collectCareerDocs(cfg);
  if (docs.length === 0) {
    console.error("✗ 検査不成立: career タグの記事が 0 件（doc-meta-index の破損を疑う）");
    process.exit(2);
  }
  const careerSlugs = docs.map((d) => d.slug);
  const { inboundLinks, affiliateBySlug, siteFiles, extraScanned } = scanSiteSources(careerSlugs);

  // GA4 の pagePath は 2026-08-22 の移行後は正規 URL（/exam/…）。旧 /docs/ だけ見ると career 記事が 1 本も当たらず
  // 「観測範囲外」と誤報告する（2026-10-11 実例）。slugFromKey が旧・正規の両方を slug に寄せる。同じ slug へ複数行
  //（旧 URL と正規 URL・クエリ付き）が来たら合算する
  const ga4PageBySlug = new Map();
  for (const r of ga4Page.rows ?? []) {
    const slug = slugFromKey(r.page ?? "");
    if (!slug) continue;
    const cur = ga4PageBySlug.get(slug) ?? { users: 0, sessions: 0 };
    cur.users += r.activeUsers ?? 0;
    cur.sessions += r.sessions ?? 0;
    ga4PageBySlug.set(slug, cur);
  }

  const gscBySlug = new Map();
  let gscCareerRows = 0;
  for (const r of foldFragmentRows(gscPageQuery.rows ?? [], { queryIndex: 1 })) {
    const [url, query] = r.keys ?? [];
    if (!url) continue;
    const slug = slugFromKey(url);
    if (!slug || !inboundLinks.has(slug)) continue;
    gscCareerRows += 1;
    const cur = gscBySlug.get(slug) ?? { impressions: 0, clicks: 0, positions: [], queries: [] };
    cur.impressions += r.impressions ?? 0;
    cur.clicks += r.clicks ?? 0;
    if (typeof r.position === "number") cur.positions.push(r.position);
    cur.queries.push({ query, impressions: r.impressions ?? 0, clicks: r.clicks ?? 0 });
    gscBySlug.set(slug, cur);
  }

  const ledger = docs.map((d) => {
    const gsc = gscBySlug.get(d.slug);
    const ga = ga4PageBySlug.get(d.slug);
    const aff = affiliateBySlug.get(d.slug) ?? { careerAffiliate: 0, placements: [] };
    const avgPos =
      gsc && gsc.positions.length
        ? Number((gsc.positions.reduce((s, n) => s + n, 0) / gsc.positions.length).toFixed(1))
        : null;
    return {
      ...d,
      gscImpressions: gsc?.impressions ?? 0,
      gscClicks: gsc?.clicks ?? 0,
      gscPosition: avgPos,
      topQueries: (gsc?.queries ?? []).sort((a, b) => b.impressions - a.impressions).slice(0, 3),
      ga4Users: ga?.users ?? null,
      ga4Sessions: ga?.sessions ?? null,
      inboundLiteralLinks: inboundLinks.get(d.slug) ?? 0,
      careerAffiliateCount: aff.careerAffiliate,
      placements: [...new Set(aff.placements)],
    };
  });

  const inGa4Top = ledger.filter((r) => r.ga4Users != null).length;
  // 照合の崩れ（URL 体系の変更など）を「career 記事は観測範囲外」の緑に見せない: GA4 に公開記事の行が十分あるのに
  // career 記事が 1 本も当たらないなら、照合側の不具合として検査不成立にする（CLAUDE.md §9）
  const ga4DocRows = (ga4Page.rows ?? []).filter((r) => slugFromKey(r.page ?? "")).length;
  if (inGa4Top === 0 && ga4DocRows >= 100) {
    console.error(`✗ 検査不成立: GA4 page に公開記事の行が ${ga4DocRows} 件あるのに career 記事が 1 本も照合できない（URL の照合を疑う）`);
    process.exit(2);
  }
  if (inGa4Top === 0) {
    warnings.push(
      `GA4 page スナップショットは ${(ga4Page.rows ?? []).length} 行（limit ${ga4Page.meta?.limit ?? "?"}）で、career 記事は 1 本も入っていない。` +
        "users/sessions は「0」ではなく「観測範囲外」なので断定に使わない",
    );
  }

  // --- 高意図 query ---
  const terms = cfg.highIntentQueryTerms;
  let hiImpr = 0;
  let hiClicks = 0;
  const hiRows = [];
  for (const r of foldFragmentRows(gscPageQuery.rows ?? [], { queryIndex: 1 })) {
    const [url, query] = r.keys ?? [];
    if (!query || !isHighIntentQuery(query, terms)) continue;
    hiImpr += r.impressions ?? 0;
    hiClicks += r.clicks ?? 0;
    hiRows.push({
      query,
      url,
      impressions: r.impressions ?? 0,
      clicks: r.clicks ?? 0,
      position: r.position ?? null,
    });
  }
  hiRows.sort((a, b) => b.impressions - a.impressions);

  // --- affiliate CTA ---
  const byLabel = foldEvents(ga4Label.rows ?? [], "label", {
    impressionEvent: "affiliate_cta_impression",
    clickEvent: "affiliate_cta_click",
  });
  const byPlacement = foldEvents(ga4Placement.rows ?? [], "placement", {
    impressionEvent: "affiliate_cta_impression",
    clickEvent: "affiliate_cta_click",
  });
  const totalImpr = [...byPlacement.map.values()].reduce((s, v) => s + v.impressions, 0);
  const totalClicks = [...byPlacement.map.values()].reduce((s, v) => s + v.clicks, 0);

  // 配置の語彙（台帳 config.cta-placements）と照らす。語彙に無い配置は数字を残したまま WARN（落とすと凍結した基線との合計がずれる）。
  // 撤去済みの配置に表示があるのは、窓が撤去日をまたいでいるだけなので異常ではない（窓が撤去日を過ぎれば消える）
  const vocab = readReportJson(join(ROOT, datasetPath("config.cta-placements"))).affiliate;
  for (const [placement, v] of byPlacement.map.entries()) {
    if (placement === "(not set)" || placement === "") continue;
    const known = vocab[placement];
    if (!known) {
      warnings.push(`配置の語彙（${datasetPath("config.cta-placements")}）に無い placement: ${placement}（表示 ${v.impressions} / クリック ${v.clicks}）。新しい配置なら語彙に足す`);
    } else if (known.status === "retired" && v.impressions + v.clicks > 0) {
      say(`  INFO 撤去済みの配置 ${placement}（${known.label}${known.retiredAt ? `・${known.retiredAt} 撤去` : ""}）に窓内の表示 ${v.impressions} / クリック ${v.clicks}（窓が撤去日をまたいでいる）`);
    }
  }

  // (not set) は label / placement の**両方**を見る。片方だけ見ると、
  // 「表示には placement が付くがクリックには付かない」面（= クリックの帰属が丸ごと消える）を見逃す。
  //
  // ただし原因は 2 通りあり、混同すると存在しない配線バグを追いかけることになる。
  //   (a) 窓の始端が**カスタムディメンションの作成日より前** → GA4 は遡及しないので (not set) が出る。仕様。
  //   (b) 窓が全て作成日以降なのに (not set) がある → 本当に label/placement を出していない面がある。
  // 2026-08-21 に (a) を (b) と読み違えた（cta_placement 作成 2026-07-25 / 窓の始端 07-16）ので、
  // ここで機械的に切り分ける。
  const notSetFindings = [];
  for (const [dim, param, folded] of [
    ["label", "event_label", byLabel],
    ["placement", "cta_placement", byPlacement],
  ]) {
    const notSet = [...folded.map.entries()].filter(([k]) => k === "(not set)" || k === "");
    if (!notSet.length) continue;
    const clicks = notSet.reduce((s, [, v]) => s + v.clicks, 0);
    const impressions = notSet.reduce((s, [, v]) => s + v.impressions, 0);
    const registeredAt = cfg.dimensionRegisteredAt?.[param] ?? null;
    const verdict = classifyNotSet({ windowStart: windows.ga4.start, registeredAt });
    const share = totalClicks ? `（全クリックの ${((clicks / totalClicks) * 100).toFixed(0)}%）` : "";
    const cause =
      verdict.kind === "pre-registration"
        ? `窓の始端 ${windows.ga4.start} が ${param} の作成日 ${registeredAt} より ${verdict.preRegistrationDays} 日前。` +
          "GA4 は作成日より前へ遡及しないため**仕様どおり**で、配線欠落ではない。" +
          `判定は ${registeredAt} 以降の窓で行う`
        : verdict.kind === "wiring-gap"
          ? `窓は全て ${param} 作成日（${registeredAt}）以降。` +
            "**本当に label/placement を出していない面がある**（Phase 03 の対象）"
          : `${param} の作成日が設定に無く、遡及不可か配線欠落かを切り分けられない`;
    notSetFindings.push({ dim, param, clicks, impressions, registeredAt, ...verdict, cause });
    warnings.push(`by-${dim} の (not set): 表示 ${impressions} / クリック ${clicks}${share}。${cause}`);
  }

  // --- A8 ---
  const startMonth = windows.ga4.start.slice(0, 7);
  const endMonth = windows.ga4.end.slice(0, 7);
  const a8All = a8.records ?? [];
  const a8InWindow = a8All.filter((r) => r.month >= startMonth && r.month <= endMonth);

  // --- 起票時基線との比較 ---
  // 基線は凍結ファイル（config の baseline が指す日）から読む。数字を config に写さない
  const frozenBase = readReportJson(join(ROOT, datasetPath(cfg.baseline.dataset, { date: cfg.baseline.date })));
  const base = {
    affiliateImpressions: frozenBase.funnel.affiliateCta.totalImpressions,
    affiliateClicks: frozenBase.funnel.affiliateCta.totalClicks,
    highIntentQueryImpressions: frozenBase.funnel.highIntentQuery.impressions,
  };
  const drift = [];
  const cmp = (name, now, was) => {
    if (!was) return;
    const ratio = now / was;
    if (ratio < 0.7 || ratio > 1.4) {
      drift.push(`${name}: 起票時 ${was} → 今回 ${now}（${(ratio * 100).toFixed(0)}%）`);
    }
  };
  cmp("affiliate 表示", totalImpr, base.affiliateImpressions);
  cmp("affiliate クリック", totalClicks, base.affiliateClicks);
  cmp("高意図 query 表示", hiImpr, base.highIntentQueryImpressions);

  const pillarSummary = {};
  for (const r of ledger) {
    const p = (pillarSummary[r.pillar] ??= { articles: 0, gscImpressions: 0, gscClicks: 0, inboundLinks: 0 });
    p.articles += 1;
    p.gscImpressions += r.gscImpressions;
    p.gscClicks += r.gscClicks;
    p.inboundLinks += r.inboundLiteralLinks;
  }

  const noteCareer = collectNoteCareer(cfg);

  // 配置ルール単位: ページ別があればルールを一意に決めて数え、無ければ面の合計（面を共有するルールは分けられない）
  const placementRules = readReportJson(join(ROOT, datasetPath("config.affiliate-placements"))).rules;
  let byRuleSection;
  if (ga4ByPage?.meta) {
    const index = readReportJson(join(ROOT, "src/config/doc-meta-index.json"));
    const attributed = attributeByPage(
      placementRules,
      { start: ga4ByPage.meta.startDate, end: ga4ByPage.meta.endDate },
      ga4ByPage.rows ?? [],
      (path) => pageContextOf(path, index, slugFromKey),
      readLabelProgramMap(ROOT),
      a8All,
      { matchesPage },
    );
    byRuleSection = { byRule: attributed.byRule, byRuleWindow: { ...attributed.window, source: "page" }, unattributed: attributed.unattributed, clickLog: attributed.clickLog };
    if (attributed.unattributed.clicks > 0) {
      warnings.push(`ページ別のクリック ${attributed.unattributed.clicks} 件がどの配置ルールにも当たらない（撤去前の面・ラベル未登録・ページ不明。unattributed.top を見る）`);
    }
  } else {
    byRuleSection = {
      byRule: joinRulesToWindow(
        placementRules,
        ga4Placement.meta ? { start: ga4Placement.meta.startDate, end: ga4Placement.meta.endDate } : null,
        byPlacement.map,
        a8All,
      ),
      ...(ga4Placement.meta ? { byRuleWindow: { start: ga4Placement.meta.startDate, end: ga4Placement.meta.endDate, source: "placement" } } : {}),
    };
  }

  // A8 の成果別（1 成果 1 行）をページと案件で配置ルールへ寄せる。成果の出どころの真実源（GA4 の clickLog は取りこぼす）
  {
    const index = readReportJson(join(ROOT, "src/config/doc-meta-index.json"));
    const reportLog = inputs.a8 ? readReportJson(inputs.a8) : {};
    byRuleSection.conversions = attributeConversions(reportLog.conversions ?? [], placementRules, (path) => pageContextOf(path, index, slugFromKey), { matchesPage });
    // 広告リンクがページの URL を渡すようになった後の成果でページが取れないのは、リファラ方針の退行か他サイト経由
    const lost = byRuleSection.conversions.filter((c) => !c.pageKnown && Date.parse(c.clickedAt) >= Date.parse(REFERRER_FULL_SINCE));
    if (lost.length > 0) warnings.push(`A8 の成果 ${lost.length} 件でクリックしたページが取れない（${REFERRER_FULL_SINCE} 以降のクリック）。広告リンクの referrerPolicy が外れていないか（tests/affiliate-link-referrer.test.mjs）・リファラが他サイトでないかを見る`);
  }

  const result = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    windows,
    inputs: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, v ? relative(v) : null])),
    coverage: {
      docMetaIndexTotal: indexTotal,
      careerArticles: ledger.length,
      siteMdxScanned: siteFiles,
      extraLinkSourcesScanned: extraScanned,
      gscRowsTotal: (gscPageQuery.rows ?? []).length,
      gscRowsMatchedCareer: gscCareerRows,
      ga4LabelRowsMatched: byLabel.matched,
      ga4PlacementRowsMatched: byPlacement.matched,
      careerArticlesInGa4Top: inGa4Top,
      noteCareerArticles: noteCareer.length,
    },
    funnel: {
      highIntentQuery: { impressions: hiImpr, clicks: hiClicks, rows: hiRows.slice(0, 25) },
      internalLinks: Object.fromEntries(Object.entries(pillarSummary).map(([k, v]) => [k, v.inboundLinks])),
      affiliateCta: {
        byPlacement: Object.fromEntries(byPlacement.map),
        byLabel: Object.fromEntries([...byLabel.map].sort((a, b) => b[1].impressions - a[1].impressions)),
        totalImpressions: totalImpr,
        totalClicks: totalClicks,
        ctr: totalImpr ? totalClicks / totalImpr : null,
        notSet: notSetFindings,
        ...byRuleSection,
      },
      a8: {
        window: sumA8(a8InWindow),
        allTime: sumA8(a8All),
        monthsInWindow: [...new Set(a8InWindow.map((r) => r.month))],
      },
      afb: afb ? { observedAt: afb.observedAt, period: afb.period, counts: summarizeAfb(afb) } : null,
    },
    pillars: pillarSummary,
    ledger,
    noteCareer,
    baselineDrift: drift,
    warnings,
  };

  if (checkOnly) {
    console.log(`[report-career-funnel --check] 完走（career 記事 ${ledger.length} 本・警告 ${warnings.length}・書き込みなし）`);
    return;
  }
  // 中止するなら latest も書かない（失敗した実行が成果物だけ更新するのを防ぐ）。
  const frozen = freeze ? join(ROOT, datasetPath("analysis.career-funnel-baseline", { date: windows.ga4.end })) : null;
  if (frozen) {
    // 基線は「その時点のサイトの姿」を固定するもので、上書きすると比較対象そのものが動く。
    // ファイル名は GA4 窓の終端日なので、同じ窓の取得データのまま記事を増やして再凍結すると
    // 名前は同じまま careerArticles だけが増え、差分が消える（2026-09-22 に実際に起きた:
    // 第 2 波を出荷した後に再実行し、39 本の基線が 44 本へ書き換わった）。
    // 明示の --refreeze が無ければ既存を守る。
    if (existsSync(frozen) && !process.argv.includes("--refreeze")) {
      console.error(
        `✗ 基線 ${relative(frozen)} は既に存在します（凍結済み）。上書きすると比較対象が動くため中止しました。\n` +
          `  意図して撮り直すなら --refreeze を付けてください。別の窓で凍結したいなら GA4 スナップショットを更新してから実行します。`,
      );
      process.exit(1);
    }
  }
  for (const id of ["analysis.career-funnel", "analysis.career-funnel-report"]) mkdirSync(dirname(join(ROOT, datasetPath(id))), { recursive: true });
  writeFileSync(join(ROOT, datasetPath("analysis.career-funnel")), `${JSON.stringify(result, null, 2)}\n`);
  writeFileSync(join(ROOT, datasetPath("analysis.career-funnel-report")), renderMarkdown(result, cfg));
  if (frozen) {
    mkdirSync(dirname(frozen), { recursive: true });
    writeFileSync(frozen, `${JSON.stringify(result, null, 2)}\n`);
  }

  say(
    `[report-career-funnel] career 記事 ${ledger.length} 本 / site MDX ${siteFiles} 件＋設定 ${extraScanned} 件を実走査 / ` +
      `GSC ${gscCareerRows}/${(gscPageQuery.rows ?? []).length} 行が career に一致 / WARN ${warnings.length}`,
  );
  for (const w of warnings) say(`  WARN ${w}`);
  say(
    result.funnel.afb
      ? `  afb: pending ${result.funnel.afb.counts.pending} approved ${result.funnel.afb.counts.approved} rejected ${result.funnel.afb.counts.rejected}`
      : "  afb: 未取得",
  );
  if (frozen) say(`  基線を凍結: ${relative(frozen)}`);
  if (jsonOut) process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  else say(`  出力: ${datasetPath("analysis.career-funnel")}・${datasetPath("analysis.career-funnel-report")}`);
}

function renderMarkdown(r, cfg) {
  const L = [];
  const pct = (v) => (v == null ? "—" : `${(v * 100).toFixed(2)}%`);
  L.push("# キャリアファネル基線レポート", "");
  L.push(`生成: ${r.generatedAt}`, "");
  L.push("> [!warning]");
  L.push("> GA4 と GSC は取得遅延が違うため**窓が一致しない**。出所を跨いで CTR や EPC を割らないこと。");
  L.push(`> GA4 ${r.windows.ga4.start}〜${r.windows.ga4.end} ／ GSC ${r.windows.gsc.start}〜${r.windows.gsc.end}`, "");

  L.push("## 実検査の内訳", "");
  L.push("_「異常 0 件」と「1 件も検査していない」を区別するための欄（CLAUDE.md §9）。_", "");
  L.push("| 対象 | 件数 |", "|---|---|");
  for (const [k, v] of Object.entries(r.coverage)) L.push(`| ${k} | ${v} |`);
  L.push("");

  if (r.warnings.length) {
    L.push("## WARN", "");
    for (const w of r.warnings) L.push(`- ${w}`);
    L.push("");
  }

  L.push("## 漏斗", "");
  L.push("### 1. 高意図 query（GSC 窓）", "");
  L.push(`表示 ${r.funnel.highIntentQuery.impressions} ／ クリック ${r.funnel.highIntentQuery.clicks}`, "");
  L.push(`語彙: ${cfg.highIntentQueryTerms.join("・")}`, "");
  if (r.funnel.highIntentQuery.rows.length) {
    L.push("| query | 表示 | クリック | 順位 |", "|---|---|---|---|");
    for (const q of r.funnel.highIntentQuery.rows.slice(0, 15)) {
      L.push(`| ${q.query} | ${q.impressions} | ${q.clicks} | ${q.position == null ? "—" : q.position.toFixed(1)} |`);
    }
  } else {
    L.push("_該当 0 件。GSC は低ボリューム行を落とすため「無い」ではなく「見えていない」可能性がある。_");
  }
  L.push("");

  L.push("### 2. キャリアページの流入（GA4 窓）", "");
  L.push(`GA4 上位ページに入った career 記事: ${r.coverage.careerArticlesInGa4Top} / ${r.coverage.careerArticles} 本`, "");

  L.push("### 3. 柱ごとの検索と内部リンク", "");
  L.push("_被リンクは literal リンクの本数であり、実際の遷移ではない。回遊の実測ではなく構造の proxy。_", "");
  L.push("| 柱 | 記事 | GSC 表示 | GSC クリック | 被リンク |", "|---|---|---|---|---|");
  for (const [p, v] of Object.entries(r.pillars).sort((a, b) => b[1].articles - a[1].articles)) {
    L.push(`| ${p} | ${v.articles} | ${v.gscImpressions} | ${v.gscClicks} | ${v.inboundLinks} |`);
  }
  L.push("");

  L.push("### 4. affiliate CTA（GA4 窓）", "");
  L.push(
    `表示 ${r.funnel.affiliateCta.totalImpressions} ／ クリック ${r.funnel.affiliateCta.totalClicks} ／ CTR ${pct(r.funnel.affiliateCta.ctr)}`,
    "",
  );
  L.push("| placement | 表示 | クリック | CTR |", "|---|---|---|---|");
  for (const [k, v] of Object.entries(r.funnel.affiliateCta.byPlacement)) {
    L.push(`| ${k} | ${v.impressions} | ${v.clicks} | ${pct(v.impressions ? v.clicks / v.impressions : null)} |`);
  }
  L.push("");
  L.push("| label | 表示 | クリック |", "|---|---|---|");
  for (const [k, v] of Object.entries(r.funnel.affiliateCta.byLabel).slice(0, 12)) {
    L.push(`| ${k} | ${v.impressions} | ${v.clicks} |`);
  }
  L.push("");
  const rw = r.funnel.affiliateCta.byRuleWindow;
  if (rw) {
    L.push(`配置ルール別（${rw.start}〜${rw.end}・${rw.source === "page" ? "ページ別からルールを一意に決めた数字" : "面の合計（同じ面のルールは分けられない）"}）`, "");
    L.push("| ルール | 案件 | 面 | 表示 | クリック | 分けられない表示/クリック |", "|---|---|---|---|---|---|");
    for (const x of r.funnel.affiliateCta.byRule ?? []) {
      L.push(`| ${x.ruleId} | ${x.program} | ${x.slot} | ${x.ga4.impressions} | ${x.ga4.clicks} | ${x.ga4.impressionsShared ?? 0}/${x.ga4.clicksShared ?? 0} |`);
    }
    L.push("");
  }
  const log = r.funnel.affiliateCta.clickLog ?? [];
  if (log.length) {
    L.push("クリックの出どころ（A8 の発生日と突き合わせる）", "", "| 日付 | ページ | 案件 | 面 | ルール | クリック |", "|---|---|---|---|---|---|");
    for (const c of log) L.push(`| ${c.date} | ${c.page} | ${c.program ?? c.label} | ${c.placement} | ${c.ruleId ?? "—"} | ${c.clicks} |`);
    L.push("");
  }

  L.push("### 5. A8 成果", "");
  const conv = r.funnel.affiliateCta.conversions ?? [];
  if (conv.length) {
    L.push("成果の出どころ（A8 の成果別・1 成果 1 行。ページはクリックしたページ）", "", "| クリック | 案件 | 状態 | 発生額 | ページ | 候補ルール |", "|---|---|---|---|---|---|");
    for (const c of conv) L.push(`| ${c.clickedAt.slice(0, 16).replace("T", " ")} | ${c.program ?? "—"} | ${c.status} | ¥${c.grossRevenueYen} | ${c.page ?? "（不明・ページの URL を渡す前）"} | ${c.candidates.map((x) => `${x.ruleId}（${x.slot}）`).join("・") || "—"} |`);
    L.push("");
  }
  const w = r.funnel.a8.window;
  const a = r.funnel.a8.allTime;
  L.push(
    `窓内（${r.funnel.a8.monthsInWindow.join("・") || "該当月なし"}）: 発生 ${w.conversions} ／ 確定 ${w.approved} ／ 確定報酬 ¥${w.revenueYen}`,
  );
  L.push(`累計: 発生 ${a.conversions} ／ 確定 ${a.approved} ／ 確定報酬 ¥${a.revenueYen}`, "");
  L.push("_A8 管理画面のクリックは口座共用（stats47 と同居）のため分母に使わない。分母は GA4。_", "");

  L.push("### 6. afb 成果（公式 API）", "");
  if (r.funnel.afb) {
    const c = r.funnel.afb.counts;
    L.push(
      `取得: ${r.funnel.afb.observedAt}（窓 ${r.funnel.afb.period.start}〜${r.funnel.afb.period.end}）／ pending ${c.pending} ／ approved ${c.approved} ／ rejected ${c.rejected}`,
      "",
    );
  } else {
    L.push("afb: 未取得（fetch-afb-outcomes.mjs --commit が未実行、または fetch-metrics.yml が止まっている）", "");
  }

  if (r.baselineDrift.length) {
    L.push("## 起票時基線からのずれ（±30% 超）", "");
    for (const d of r.baselineDrift) L.push(`- ${d}`);
    L.push("");
  }

  L.push("## 記事台帳", "");
  L.push("| slug | 柱 | 公開 | GSC 表示 | クリック | 順位 | 被リンク | CTA |", "|---|---|---|---|---|---|---|---|");
  for (const d of [...r.ledger].sort((x, y) => y.gscImpressions - x.gscImpressions)) {
    L.push(
      `| ${d.slug} | ${d.pillar} | ${d.published ? "○" : "×"} | ${d.gscImpressions} | ${d.gscClicks} | ` +
        `${d.gscPosition ?? "—"} | ${d.inboundLiteralLinks} | ${d.careerAffiliateCount} |`,
    );
  }
  L.push("");

  L.push("## note 側キャリア記事", "");
  L.push("| utmCampaign | 状態 | 価格 | noteId |", "|---|---|---|---|");
  for (const n of r.noteCareer) {
    L.push(`| ${n.utmCampaign} | ${n.noteStatus ?? "—"} | ${n.notePricing ?? "—"} | ${n.noteId ?? "—"} |`);
  }
  L.push("");
  return `${L.join("\n")}\n`;
}

if (process.argv[1] && toPosix(process.argv[1]).endsWith("report-career-funnel.mjs")) main();
