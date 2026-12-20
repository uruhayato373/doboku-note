import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveRedirect } from "../scripts/lib/redirect-matcher.mjs";
import {
  checkSitemapConflicts,
  htmlHasNoindex,
  parseNoindexHeaderPatterns,
  parseSitemapLocs,
} from "../scripts/lib/sitemap-conflicts.mjs";

const ORIGIN = "https://doboku-note.com";
const redirectsText = [
  "/docs/old /exam/new 301",
  "/docs/river/* / 301",
  "/standards/:agency/:document/chapters/:chapter /standards/:agency/:document/:chapter 301",
].join("\n");
const headers = "/standards-data/*\n  Cache-Control: x\n  X-Robots-Tag: noindex, follow\n/other\n  X-Robots-Tag: all\n";

test(":placeholder は 1 区間にだけ当たり、転送先へ展開される", () => {
  assert.equal(resolveRedirect(redirectsText, "/standards/mlit/common/chapters/3-2").to, "/standards/mlit/common/3-2");
  assert.equal(resolveRedirect(redirectsText, "/standards/mlit/common/3-2"), null);
  assert.equal(resolveRedirect(redirectsText, "/standards/a/b/c/chapters/3-2"), null);
});

test("robots meta は属性の順序・引用符を問わず noindex を拾う", () => {
  assert.equal(htmlHasNoindex('<meta content="noindex, follow" name="robots"/>'), true);
  assert.equal(htmlHasNoindex("<meta name='robots' content='index,follow'>"), false);
  assert.equal(htmlHasNoindex('<meta name="description" content="noindex の話">'), false);
});

test("_headers の noindex パターンだけを取り出す", () => {
  assert.deepEqual(parseNoindexHeaderPatterns(headers), ["/standards-data/*"]);
});

test("サイトマップの転送・noindex（meta/header）・ページ無しを型別に数え、緑の URL は数えない", () => {
  const pages = {
    "/": "<html></html>",
    "/ok": '<meta name="robots" content="index,follow">',
    "/hidden": '<meta name="robots" content="noindex">',
  };
  const locs = ["/", "/ok", "/hidden", "/docs/old", "/docs/river/x", "/standards-data/a", "/missing"].map((p) => `${ORIGIN}${p}`);
  const r = checkSitemapConflicts(locs, ORIGIN, {
    redirectsText,
    noindexHeaderPatterns: parseNoindexHeaderPatterns(headers),
    readHtml: (path) => pages[path] ?? null,
  });
  assert.equal(r.total, 7);
  assert.equal(r.checked, 7);
  assert.deepEqual(r.byKind, { "noindex-meta": 1, redirect: 2, "noindex-header": 1, "no-page": 1 });
});

test("<loc> の取り出しと、別オリジン・末尾スラッシュの検出", () => {
  const xml = `<urlset><url><loc>${ORIGIN}/a/</loc></url><url><loc>https://example.com/b</loc></url></urlset>`;
  const locs = parseSitemapLocs(xml);
  assert.equal(locs.length, 2);
  const r = checkSitemapConflicts(locs, ORIGIN, { readHtml: () => "<html></html>" });
  assert.deepEqual(r.byKind, { "trailing-slash": 1, "foreign-origin": 1 });
  assert.equal(r.checked, 1);
});
