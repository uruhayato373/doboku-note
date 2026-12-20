/**
 * sitemap-conflicts.mjs — サイトマップの URL が「リダイレクトされる」「noindex」「ページが無い」に当たらないかの判定（純関数）
 * ---------------------------------------------------------------------------
 * GSC の通知「サイトマップにリダイレクトありの URL」「noindex で除外の URL」（DN-1509）の原因は、
 * generate-sitemap.mjs が _redirects の完全一致 source と、静的ページの robots meta しか見ていなかったこと。
 * MDX 記事（robots は page 側の判定）・`*` / `:placeholder` の転送・_headers の X-Robots-Tag は素通りだった。
 * 生成（generate-sitemap.mjs）と検査（scripts/checks/check-sitemap-conflicts.mjs）が同じ判定を使う。
 * ---------------------------------------------------------------------------
 */
import { resolveRedirect } from "./redirect-matcher.mjs";
import { escapeRegExp } from "./regexp-escape.mjs";

/** サイトマップ XML から <loc> を取り出す */
export function parseSitemapLocs(xml) {
  return [...String(xml).matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1]);
}

/** 絶対 URL → パス（末尾スラッシュは残す。「/」だけはそのまま） */
export function locToPath(loc, origin) {
  const text = String(loc);
  return text.startsWith(origin) ? text.slice(origin.length) || "/" : null;
}

/** HTML の robots meta が noindex か（属性の順序・引用符・複数 meta を問わない） */
export function htmlHasNoindex(html) {
  for (const tag of String(html).matchAll(/<meta\b[^>]*>/gi)) {
    const t = tag[0];
    if (!/\bname\s*=\s*["']?(robots|googlebot)["']?/i.test(t)) continue;
    const content = t.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (content && /noindex|none/i.test(content[1] ?? content[2] ?? "")) return true;
  }
  return false;
}

/** _headers から、X-Robots-Tag に noindex を付けるパターンの一覧（`*` と `:name` は glob） */
export function parseNoindexHeaderPatterns(headersText) {
  const patterns = [];
  let current = null;
  for (const raw of String(headersText).split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith("#")) continue;
    if (!/^\s/.test(raw)) { current = raw.trim(); continue; }
    if (current && /^x-robots-tag\s*:.*noindex/i.test(raw.trim())) patterns.push(current);
  }
  return patterns;
}

export function pathMatchesHeaderPattern(path, pattern) {
  const body = pattern
    .split(/(\*|:[A-Za-z_][A-Za-z0-9_]*)/)
    .map((part) => (part === "*" ? ".*" : /^:[A-Za-z_]/.test(part) ? "[^/]+" : escapeRegExp(part)))
    .join("");
  return new RegExp(`^${body}$`).test(path);
}

/**
 * パス 1 本の問題を返す（無ければ null）。
 * kind: redirect（_redirects で転送）／noindex-header（_headers）／noindex-meta（HTML の robots meta）／no-page（HTML が無い＝404）
 * readHtml(path) は HTML 文字列か、無ければ null を返す。MDX 由来で HTML をまだ持たない呼出側は省いてよい。
 */
export function findPathConflict(path, { redirectsText = "", noindexHeaderPatterns = [], readHtml = null } = {}) {
  const hit = resolveRedirect(redirectsText, path);
  if (hit) return { kind: "redirect", detail: `${hit.rule} → ${hit.to}` };
  const header = noindexHeaderPatterns.find((pattern) => pathMatchesHeaderPattern(path, pattern));
  if (header) return { kind: "noindex-header", detail: header };
  if (readHtml) {
    const html = readHtml(path);
    if (html == null) return { kind: "no-page", detail: "out/ に HTML が無い" };
    if (htmlHasNoindex(html)) return { kind: "noindex-meta", detail: "robots meta が noindex" };
  }
  return null;
}

/** locs 全件を照合し、{ checked, violations: [{ loc, kind, detail }], byKind } を返す。 */
export function checkSitemapConflicts(locs, origin, options) {
  const violations = [];
  let checked = 0;
  for (const loc of locs) {
    const path = locToPath(loc, origin);
    if (path === null) { violations.push({ loc, kind: "foreign-origin", detail: `${origin} 以外` }); continue; }
    checked += 1;
    const conflict = findPathConflict(path, options);
    if (conflict) violations.push({ loc, ...conflict });
    else if (path !== "/" && path.endsWith("/")) violations.push({ loc, kind: "trailing-slash", detail: "末尾スラッシュ（Pages は無しの形が正規）" });
  }
  const byKind = {};
  for (const v of violations) byKind[v.kind] = (byKind[v.kind] ?? 0) + 1;
  return { total: locs.length, checked, violations, byKind };
}
