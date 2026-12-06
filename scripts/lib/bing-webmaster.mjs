// bing-webmaster（純粋ロジック）— Bing Webmaster Tools JSON API の応答を正規化する。I/O は scripts/search/fetch-bing-webmaster.mjs。
//
// 応答は WCF 形式で `{ d: [ { Date: "/Date(1695366000000-0700)/", Query, Clicks, Impressions, ... } ] }`。
// GetQueryStats / GetPageStats の Date は集計バケットの開始（週次バケットと見られるが初回取得まで未検証）。
// ここでは解釈を足さず、バケット日付と値をそのまま残す（週への按分はしない）。

/** "/Date(ms±hhmm)/" → 現地（オフセット適用）の YYYY-MM-DD。読めなければ null。 */
export function parseBingDate(raw) {
  const m = /\/Date\((-?\d+)([+-]\d{4})?\)\//.exec(String(raw ?? ''));
  if (!m) return null;
  let ms = Number(m[1]);
  if (m[2]) {
    const sign = m[2][0] === '-' ? -1 : 1;
    ms += sign * (Number(m[2].slice(1, 3)) * 60 + Number(m[2].slice(3, 5))) * 60000;
  }
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * kind: 'query' | 'page' | 'traffic'。page の Query 欄にはページ URL が入る（API 仕様）。
 * since（YYYY-MM-DD）より前のバケットは落とす（半年分を毎週積まないため）。
 */
export function normalizeBing(kind, body, { since = null } = {}) {
  const list = Array.isArray(body?.d) ? body.d : [];
  const rows = [];
  for (const r of list) {
    const date = parseBingDate(r.Date);
    if (!date || (since && date < since)) continue;
    const base = { date, clicks: n(r.Clicks), impressions: n(r.Impressions) };
    if (kind === 'traffic') rows.push(base);
    else rows.push({ ...base, [kind === 'page' ? 'page' : 'query']: String(r.Query ?? ''), avgClickPosition: n(r.AvgClickPosition), avgImpressionPosition: n(r.AvgImpressionPosition) });
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * GetCrawlStats（日次・直近 6 か月）→ クロールと索引の数。InIndex が Bing の索引に入っているページ数。
 * 項目名は Microsoft の文書の応答例のとおり。応答に無い項目は 0 ではなく null で残す（無いものを 0 と読まない）。
 */
const CRAWL_FIELDS = { crawledPages: 'CrawledPages', inIndex: 'InIndex', inLinks: 'InLinks', code2xx: 'Code2xx', code301: 'Code301', code302: 'Code302', code4xx: 'Code4xx', code5xx: 'Code5xx', allOtherCodes: 'AllOtherCodes', blockedByRobotsTxt: 'BlockedByRobotsTxt', crawlErrors: 'CrawlErrors', containsMalware: 'ContainsMalware' };
const orNull = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
export function normalizeBingCrawl(body, { since = null } = {}) {
  const rows = [];
  for (const r of Array.isArray(body?.d) ? body.d : []) {
    const date = parseBingDate(r.Date);
    if (!date || (since && date < since)) continue;
    rows.push({ date, ...Object.fromEntries(Object.entries(CRAWL_FIELDS).map(([k, src]) => [k, orNull(r[src])])) });
  }
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** GetCrawlIssues → クロールで問題のあった URL（issues は Bing の列挙値の数値か名前をそのまま残す）。 */
export function normalizeBingIssues(body) {
  return (Array.isArray(body?.d) ? body.d : []).map((r) => ({ url: String(r.Url ?? ''), httpCode: orNull(r.HttpCode), issues: r.Issues ?? null, inLinks: orNull(r.InLinks) }));
}

/** GetFeeds → Bing に登録済みの sitemap・フィード。 */
export function normalizeBingFeeds(body) {
  return (Array.isArray(body?.d) ? body.d : []).map((r) => ({ url: String(r.Url ?? ''), type: r.Type ?? null, status: r.Status ?? null, urlCount: orNull(r.UrlCount), submitted: parseBingDate(r.Submitted), lastCrawled: parseBingDate(r.LastCrawled) }));
}

/** sitemap が Bing に登録済みか（URL の末尾の / と大文字小文字の違いは同じとみなす）。 */
export const hasFeed = (feeds, sitemapUrl) => {
  const norm = (u) => String(u ?? '').toLowerCase().replace(/\/$/, '');
  return feeds.some((f) => norm(f.url) === norm(sitemapUrl));
};

/** API キーを含む URL をログへ出さないための伏せ字。 */
export const redactKey = (s) => String(s ?? '').replace(/apikey=[^&\s]+/gi, 'apikey=***');
