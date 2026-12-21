import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// DN-1515: 新設トークンの前景・背景が light / dark ともに WCAG 通常文字 4.5:1 以上であること。
const css = readFileSync(new URL('../src/styles/globals.css', import.meta.url), 'utf8');

// DN-1515 のコメントから次の空行までを 1 組として取り、順に light / dark とみなす
const groups = [...css.matchAll(/\/\* DN-1515[^\n]*\*\/\n((?:\s+--[\w-]+:[^\n]*\n)+)/g)].map((m) => {
  const vars = {};
  for (const line of m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) vars[line[1]] = line[2];
  return vars;
});

const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('DN-1515 のトークンが light と dark の両方に定義されている', () => {
  assert.equal(groups.length, 2);
  const names = ['step-badge-bg', 'step-badge-ink', 'compare-target-bg', 'compare-target-ink', 'pdca-note-ink'];
  for (const g of groups) for (const n of names) assert.ok(g[n], `${n} 未定義`);
});

test('前景と背景の組が両テーマで 4.5:1 以上', () => {
  const pairs = [['step-badge-ink', 'step-badge-bg'], ['compare-target-ink', 'compare-target-bg']];
  for (const [i, g] of groups.entries()) {
    for (const [fg, bg] of pairs) assert.ok(ratio(g[fg], g[bg]) >= 4.5, `${i ? 'dark' : 'light'} ${fg}/${bg} = ${ratio(g[fg], g[bg]).toFixed(2)}`);
  }
});

test('PDCA の 4 色の丸の上の文字が 4.5:1 以上', () => {
  const src = readFileSync(new URL('../src/components/ui/PdcaCycle/PdcaCycle.tsx', import.meta.url), 'utf8');
  const colors = [...src.matchAll(/bg:\s*'(#[0-9A-Fa-f]{6})'/g)].map((m) => m[1]);
  assert.equal(colors.length, 4);
  for (const [i, g] of groups.entries()) for (const c of colors) assert.ok(ratio(g['pdca-note-ink'], c) >= 4.5, `${i ? 'dark' : 'light'} ${c}`);
});

test('3 つのコンポーネントがトークンを参照し、生の色や白文字を残さない', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const topics = read('src/app/topics/[slug]/page.tsx');
  assert.match(topics, /--step-badge-bg/);
  assert.match(topics, /--step-badge-ink/);
  const compare = read('src/app/standards/compare/page.tsx');
  assert.match(compare, /--compare-target-bg/);
  assert.match(compare, /--compare-target-ink/);
  assert.match(compare, /基準/);
  assert.match(compare, /比較先/);
  const pdca = read('src/components/ui/PdcaCycle/PdcaCycle.tsx');
  assert.match(pdca, /--pdca-note-ink/);
  assert.doesNotMatch(pdca, /fill="white"|text-white/);
});
