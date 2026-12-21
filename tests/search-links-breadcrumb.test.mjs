import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("パンくずの表示名は日本語", () => {
  for (const f of ["src/app/search/page.tsx", "src/app/tools/page.tsx", "src/components/tools/ToolPageShell.tsx"]) {
    const src = read(f);
    const line = src.split("\n").find((l) => l.includes("breadcrumb="));
    assert.ok(line, f);
    assert.doesNotMatch(line, /label: ["'](Home|Search|Tools)["']/, f);
    assert.match(line, /ホーム/, f);
  }
});

test("パンくずのリンクは 24px 以上の高さを持つ", () => {
  assert.match(read("src/components/ui/Breadcrumb/Breadcrumb.tsx"), /inline-flex min-h-8/);
});

test("/links の目次トグルは aria-expanded と aria-controls を持ち 640px 以上で隠れる", () => {
  const src = read("src/components/links/LinksToc.tsx");
  assert.match(src, /aria-expanded=\{expanded\}/);
  assert.match(src, /aria-controls=\{listId\}/);
  assert.match(src, /sm:hidden/);
  assert.match(src, /min-h-11/);
  assert.match(read("src/app/links/page.tsx"), /<LinksToc /);
});

test("/laws のテーマへのリンク文言は「のテーマへ」で終わる", () => {
  const src = read("src/app/laws/page.tsx");
  const m = [...src.matchAll(/<ButtonLink href=\{topicPath[^>]*>([^<]*)<Arrow/g)];
  assert.ok(m.length > 0);
  for (const [, text] of m) assert.match(text, /のテーマへ$/);
});

test("検索の資格絞り込みは開閉ボタンに aria-expanded と aria-controls を持つ", () => {
  const src = read("src/components/search/SearchFilters.tsx");
  assert.match(src, /aria-expanded=\{open\}/);
  assert.match(src, /aria-controls=\{panelId\}/);
});
