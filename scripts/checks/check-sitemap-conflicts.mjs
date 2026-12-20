#!/usr/bin/env node
/**
 * check-sitemap-conflicts.mjs — ビルド後のサイトマップに、転送・noindex・ページ無しの URL が無いか（通信なし）
 * ---------------------------------------------------------------------------
 * GSC の通知「サイトマップにリダイレクトありの URL」「noindex で除外の URL」（DN-1509）の再発を止める。
 * out/sitemap.xml の全 <loc> を、public/_redirects（* と :placeholder 込み）・public/_headers の X-Robots-Tag・
 * out/ の HTML（robots meta と実在）と突き合わせる。判定は scripts/lib/sitemap-conflicts.mjs（generate-sitemap.mjs と共通）。
 *
 *   npm run check-sitemap-conflicts
 *
 * 罠: out/ が要る（npm run build 後）。無い・<loc> が 0 件・HTML を 1 枚も読めないときは「検査不成立」で exit 2
 *     （0 件を緑にしない）。違反があれば exit 1。出力は 対象数・実検査数・違反数・型別の件数。
 *     out/ は slim-build-output 後でも HTML は残る前提。sitemap-legacy.xml（旧 /docs の一時 sitemap）は転送先を載せる別物なので対象外。
 * ---------------------------------------------------------------------------
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "../lib/repository-paths.mjs";
import { SITE_ORIGIN } from "../lib/site-identity.mjs";
import { checkSitemapConflicts, parseNoindexHeaderPatterns, parseSitemapLocs } from "../lib/sitemap-conflicts.mjs";

const out = join(REPO_ROOT, "out");
const sitemapFile = join(out, "sitemap.xml");
if (!existsSync(sitemapFile)) {
  console.error("[sitemap-conflicts] 検査不成立: out/sitemap.xml が無い（npm run build 後に実行）");
  process.exit(2);
}
const read = (file) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const locs = parseSitemapLocs(readFileSync(sitemapFile, "utf8"));
let htmlRead = 0;
const readHtml = (path) => {
  const rel = path === "/" ? "index" : path.slice(1);
  for (const file of [join(out, `${rel}.html`), join(out, rel, "index.html")]) {
    if (existsSync(file)) { htmlRead += 1; return readFileSync(file, "utf8"); }
  }
  return null;
};
const result = checkSitemapConflicts(locs, SITE_ORIGIN, {
  redirectsText: read(join(REPO_ROOT, "public", "_redirects")),
  noindexHeaderPatterns: parseNoindexHeaderPatterns(read(join(REPO_ROOT, "public", "_headers"))),
  readHtml,
});

console.log(`[sitemap-conflicts] 対象 ${result.total} 件 / 実検査 ${result.checked} 件（HTML 読込 ${htmlRead}）/ 違反 ${result.violations.length} 件`);
if (result.total === 0 || htmlRead === 0) {
  console.error("[sitemap-conflicts] 検査不成立: <loc> が 0 件、または HTML を 1 枚も読めていない");
  process.exit(2);
}
for (const [kind, n] of Object.entries(result.byKind)) console.log(`  ${kind}: ${n} 件`);
for (const v of result.violations.slice(0, 30)) console.log(`  ✗ ${v.kind} ${v.loc}（${v.detail}）`);
if (result.violations.length > 30) console.log(`  … ほか ${result.violations.length - 30} 件`);
process.exit(result.violations.length > 0 ? 1 : 0);
