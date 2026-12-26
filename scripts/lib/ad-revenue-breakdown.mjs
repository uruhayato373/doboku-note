/**
 * ad-revenue-breakdown.mjs — GA4 の広告収益を、ページ・端末・速報の別と、位置の比較の群別に分ける計算（純関数）
 * 読み手: scripts/reports/report-ad-revenue-breakdown.mjs・tests/ad-revenue-breakdown.test.mjs
 *
 * 約束:
 *  - 欠測を 0 にしない。取れない内訳は null か理由で返す。ホスト全体とページ合計の差は、どのページにも配らない。
 *  - セッションはページをまたいで重複するので足さない。群のセッションは、その群のページに絞った問い合わせの合計行（重複なし）だけを使う。
 */
import { AD_TRIALS, usesAdPlacement } from '../../src/lib/ad-placement-trials.mjs';
import { redirectMatcher } from './built-links.mjs';
import { isLimited } from './ga4-client.mjs';
import { parseLegacyRedirects } from './legacy-routes.mjs';
import { isFlash } from './ad-revenue-pages.mjs';

/** GA4 の応答 1 つを { 次元名: 値, 指標名: 数 } の行にする */
export function namedRows({ rows, dimensionHeaders, metricHeaders }) {
  return rows.map((row) => Object.fromEntries([
    ...dimensionHeaders.map((name, i) => [name, row.dimensionValues[i].value]),
    ...metricHeaders.map((name, i) => [name, Number(row.metricValues[i].value)]),
  ]));
}

/** この応答をそのまま足してよいか。問題を並べる（空なら足してよい） */
export function reportIssues(report) {
  if (!report) return ['未取得'];
  const issues = [];
  if (report.truncated || report.rows.length < report.rowCount) issues.push(`打ち切り（${report.rows.length} / ${report.rowCount} 行）`);
  if (report.rows.length > report.rowCount) issues.push(`行が多い（${report.rows.length} / ${report.rowCount} 行）`);
  if (isLimited(report.metadata)) issues.push('しきい値・抽出・その他への集約がかかっている');
  const keys = report.rows.map((r) => r.dimensionValues.map((d) => d.value).join('\u0000'));
  const repeated = keys.length - new Set(keys).size;
  if (repeated) issues.push(`同じ行の重複 ${repeated}`);
  if (keys.some((k) => k.split('\u0000').includes('(other)'))) issues.push('「(other)」に集約された行がある');
  if (report.rows.some((r) => r.metricValues.some((m) => !Number.isFinite(Number(m.value))))) issues.push('数でない値がある');
  return issues;
}

const addInto = (target, row, metrics) => { for (const m of metrics) target[m] = (target[m] ?? 0) + row[m]; return target; };
const pathOf = (url) => url.pathname.replace(/(.)\/$/, '$1');

/**
 * pageLocation の行を、クエリ・見出し違いを落として 1 ページに寄せる。別ホストと読めない URL は足さずに数える。
 * keys に端末などを渡すと、ページ×その値で分ける。
 */
export function foldPages(rows, { origin, metrics, keys = [] }) {
  const pages = new Map();
  const excluded = { rows: 0 };
  for (const row of rows) {
    const url = URL.canParse(row.pageLocation) ? new URL(row.pageLocation) : null;
    if (url?.origin !== origin) { excluded.rows += 1; addInto(excluded, row, metrics); continue; }
    const page = pathOf(url);
    const id = [page, ...keys.map((k) => row[k])].join('\u0000');
    if (!pages.has(id)) pages.set(id, { page, ...Object.fromEntries(keys.map((k) => [k, row[k]])), urls: 0, locations: [] });
    const entry = pages.get(id);
    entry.urls += 1;
    entry.locations.push(row.pageLocation);
    addInto(entry, row, metrics);
  }
  return { pages: [...pages.values()], excluded };
}

/** 現行ページの一覧と突き合わせる。旧 URL は転送の根拠（redirects）があるときだけ別に数え、現行ページへは足さない */
export function joinInventory(pages, inventory, redirects = new Map()) {
  const known = new Set(inventory);
  const matched = pages.filter((p) => known.has(p.page));
  const seen = new Set(matched.map((p) => p.page));
  const outside = pages.filter((p) => !known.has(p.page));
  return {
    matched,
    noRow: inventory.filter((p) => !seen.has(p)),
    redirected: outside.filter((p) => known.has(redirects.get(p.page))),
    outside: outside.filter((p) => !known.has(redirects.get(p.page))),
  };
}

export const sumBy = (rows, metrics) => rows.reduce((acc, row) => addInto(acc, row, metrics), { rows: 0, ...Object.fromEntries(metrics.map((m) => [m, 0])) });

/** 合計・速報・速報以外に分け、閲覧 1,000 回あたりの収益を付ける（閲覧 0 は null） */
export function splitFlash(pages, metrics = ['totalAdRevenue', 'publisherAdImpressions', 'screenPageViews']) {
  const part = (rows) => {
    const s = { ...sumBy(rows, metrics), rows: rows.length };
    return { ...s, rpm: s.screenPageViews > 0 ? (s.totalAdRevenue / s.screenPageViews) * 1000 : null };
  };
  return { all: part(pages), flash: part(pages.filter((p) => isFlash(p.page))), evergreen: part(pages.filter((p) => !isFlash(p.page))) };
}

/** ホスト全体とページ合計の差。説明できない差として残し、配らない */
export const unallocated = (host, pages, metric = 'totalAdRevenue') => (host == null ? null : host[metric] - sumBy(pages, [metric])[metric]);

/**
 * 位置の比較の結果。control・change・union は、それぞれのページに絞って次元なしで取った 1 行（セッションの重複なし）。
 * 比べてはいけない条件があれば issues に並べ、差を出さない。
 * @param {{ control: object|null, change: object|null, union: object|null, assigned: { control: number, change: number }, exposedAfterRevert?: number }} input
 */
export function compareArms({ control, change, union, assigned, exposedAfterRevert = 0 }) {
  const issues = [];
  if (!assigned.control || !assigned.change) issues.push('片方の群に割り当てたページが無い（前後の比較に切り替える）');
  if (!control || !change) issues.push('片方の群の値が取れない');
  if (!union) issues.push('両群を合わせた値が取れない（混ざった訪問を数えられない）');
  if (control && change && !(control.sessions > 0 && change.sessions > 0)) issues.push('訪問が 0 の群がある');
  if (exposedAfterRevert) issues.push(`戻した後に変更案で数えた訪問 ${exposedAfterRevert}`);
  const arm = (r) => (r && r.sessions > 0 ? { revenueYen: r.totalAdRevenue, sessions: r.sessions, revenuePerSession: r.totalAdRevenue / r.sessions } : null);
  const both = control && change && union ? control.sessions + change.sessions - union.sessions : null;
  if (both !== null && both < 0) issues.push('両群の合計が全体より少ない（窓か絞り込みが違う）');
  const mixedRate = both !== null && both >= 0 && union.sessions > 0 ? both / union.sessions : null;
  const a = arm(control), b = arm(change);
  return { control: a, change: b, mixedSessions: both, mixedRate, issues, difference: issues.length || !a || !b ? null : b.revenuePerSession / a.revenuePerSession - 1 };
}

/**
 * 前の期間からの収益の増減を、閲覧数の変化と千 PV あたり収益（RPM）の変化に分ける（2 つの和が増減に一致する）。
 * どちらかの期間の閲覧が 0・欠測なら null
 */
export function explainChange(before, after) {
  if (!before || !after || !(before.screenPageViews > 0 && after.screenPageViews > 0)) return null;
  const rate = (r) => r.totalAdRevenue / r.screenPageViews;
  const views = (after.screenPageViews - before.screenPageViews) * ((rate(before) + rate(after)) / 2);
  const rpm = (rate(after) - rate(before)) * ((before.screenPageViews + after.screenPageViews) / 2);
  return { total: after.totalAdRevenue - before.totalAdRevenue, byViews: views, byRpm: rpm };
}

/** 群ごとの操作の数（イベント名 → 回数）を、群の 1,000 訪問あたりにそろえる。取れない・訪問 0 は null（0 回にしない） */
export function eventsPer1000Sessions(rows, sessions) {
  if (!rows || !(sessions > 0)) return null;
  return Object.fromEntries(rows.map((r) => [r.eventName, { count: r.eventCount, per1000: (r.eventCount / sessions) * 1000 }]));
}

/** 期間中の割当の記録から、その日に数えてよい群を返す。切り戻した日からは変更案を数えない */
export function armOnDate(arm, date, { startedOn, revertedOn = null }) {
  if (!arm || date < startedOn) return null;
  return revertedOn && date >= revertedOn ? null : arm;
}

/** 1 つの前提だけを動かす感度計算（予測ではない。足し合わせない） */
export function sensitivity({ evergreenRevenueYen, evergreenJapanRpm, railRevenueYen }) {
  return {
    evergreenUp10Percent: evergreenRevenueYen * 0.1,
    japanPer1000Views: evergreenJapanRpm,
    viewsForExtra1000Yen: evergreenJapanRpm > 0 ? (1000 / evergreenJapanRpm) * 1000 : null,
    railUp20Percent: railRevenueYen * 0.2,
  };
}

/** public/_redirects の旧 → 新。旧 /docs の表（# route の行を含む）と、そのほかの固定・動的な指定。joinInventory へ渡す（.get） */
export function redirectLookup(text) {
  const legacy = parseLegacyRedirects(text);
  const match = redirectMatcher(text);
  return { get: (path) => legacy.get(path) ?? match(path) ?? undefined };
}

/** 現行ページの一覧（CSV）を パス → 分類 にする。1 列目が URL かパス、2 列目が分類（無ければ null）。見出し行は読み飛ばす */
export function parseInventory(text, origin) {
  const out = new Map();
  for (const line of String(text).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [first, second] = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const path = first === origin ? '/' : first.replace(origin, '');
    if (path.startsWith('/')) out.set(path.replace(/(.)\/$/, '$1'), second || null);
  }
  return out;
}

/** 分類ごとの収益・表示・閲覧と、行のあったページ数・行が無いページ数。一覧の分類が空なら「分類なし」 */
export function byPageClass(matched, noRow, classes, metrics = ['totalAdRevenue', 'publisherAdImpressions', 'screenPageViews']) {
  const nameOf = (path) => classes.get(path) || '分類なし';
  const out = {};
  const slot = (name) => (out[name] ??= { pages: 0, noRow: 0, ...Object.fromEntries(metrics.map((m) => [m, 0])) });
  for (const p of matched) { const s = slot(nameOf(p.page)); s.pages += 1; addInto(s, p, metrics); }
  for (const path of noRow) slot(nameOf(path)).noRow += 1;
  for (const s of Object.values(out)) s.rpm = s.screenPageViews > 0 ? (s.totalAdRevenue / s.screenPageViews) * 1000 : null;
  return out;
}

/**
 * 一覧にあるのに GA4 の行が無いページを、書き出した HTML と _redirects から分かる理由に分ける。0 円・流入なしとは決めない。
 * @param {string} path
 * @param {{ redirects: { get: (p: string) => string|undefined }, html: string|null, publishedAt?: string|null, startDate: string, endDate: string }} at
 *   html は out/ の 1 ページ（無ければ null）。publishedAt は記事の frontmatter の公開日（HTML に無いとき・書き出しが古いときに使う）
 */
export function noRowReason(path, { redirects, html, publishedAt = null, startDate, endDate }) {
  if (redirects.get(path)) return '転送元（正規 URL でない）';
  if (html !== null && /<meta name="robots" content="[^"]*noindex/.test(html)) return 'noindex';
  const canonical = html?.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (canonical && URL.canParse(canonical) && decodeURIComponent(new URL(canonical).pathname).replace(/(.)\/$/, '$1') !== path) return '正規 URL が別のページ';
  const published = html?.match(/"datePublished":\s*"(\d{4}-\d{2}-\d{2})/)?.[1] ?? publishedAt?.slice(0, 10);
  if (published > endDate) return '期間の後に公開';
  if (published > startDate) return '期間の途中で公開（公開日数が短い）';
  if (html === null) return published ? '書き出しに無い（記事はある。書き出しが古いか非公開）' : '書き出しにも記事にも無い（削除・改名・非公開）';
  if (!published) return '原因未特定（公開日が分からない）';
  return '原因未特定（期間の前から公開・索引対象。閲覧なしか計測の欠落かは分けられない）';
}

/** 案の対象でないページの理由。条件を 1 つだけ外すと対象になるなら、その条件を理由にする（判定そのものは ad-placement-trials.mjs を読む） */
const RELAXED = [
  ['転職の記事', { career: false }], ['当日の速報ページ', { live: false, slug: 'relaxed' }], ['見出しの数が範囲外', { h2Count: 6 }], ['本文が短い', { bodyLength: 1_000_000 }], ['実務の記事', { category: 'relaxed' }],
];
/**
 * 広告の位置の案の適用件数と除外理由の内訳。pages は { path, slug, docGroup, …, toc: 目次があるか, groupEnd: 区切りの位置か null }。
 * @returns {{ used: object[], usedCount: number, excluded: Record<string, number> }}
 */
export function placementBreakdown(key, pages) {
  const used = [];
  const excluded = {};
  for (const p of pages) {
    let reason = null;
    if (!AD_TRIALS[key].includes(p)) reason = RELAXED.find(([, over]) => AD_TRIALS[key].includes({ ...p, ...over }))?.[0] ?? '案の対象の種類でない';
    else if (!usesAdPlacement(key, p, { preview: null })) reason = AD_TRIALS[key].yieldsTo ? `${AD_TRIALS[AD_TRIALS[key].yieldsTo].id} を優先する` : '案が無効';
    else if (key === 'rail-first' && !p.toc) reason = '目次が無い';
    else if (key === 'exam-group-end' && p.groupEnd === null) reason = '安全な位置が無い';
    if (reason) excluded[reason] = (excluded[reason] ?? 0) + 1;
    else used.push(p);
  }
  return { used, usedCount: used.length, excluded };
}

/** 期間の末尾が確定前なら理由を返す（GA4 は当日・前日の値が後から動く）。確定していれば null */
export function provisionalReason(endDate, today) {
  const age = (Date.parse(today) - Date.parse(endDate)) / 86_400_000;
  return age >= 2 ? null : `期間の末尾 ${endDate} は確定前（${today} の時点で ${age} 日前。取り直すと値が変わる）`;
}
