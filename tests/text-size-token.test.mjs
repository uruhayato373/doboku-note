/**
 * UI の文字サイズは任意値 `text-[Npx]` でなくトークン `text-px-N` を使う（DN-1207・増やさないラチェット）。
 *
 * - `src/` の `text-[<数>px]` は基準値（0）より増えたら落ちる。値は globals.css の `--text-px-N` に足して `text-px-N` で書く。
 *   接頭辞つき（`md:text-[13px]`）・`@apply` の中・文字列の中も数える。`text-[0.8rem]`・`text-[#fff]`・`text-[var(--x)]` は対象外。
 * - トークンは font-size だけを出す（`--text-px-N--line-height` を足さない。足すと旧 text-[Npx] より行の高さが変わる）。
 * - src/lib/cn.ts の UI_TEXT_PX と globals.css のトークンが同じ値の集合（食い違うと tailwind-merge が色と取り違える）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';
import { listFiles } from '../scripts/lib/fs-walk.mjs';

const BASELINE = 0;
const SRC_EXT = /\.(tsx?|jsx?|mjs|css|mdx?)$/;
const ARBITRARY_PX = /(?<![A-Za-z0-9_-])text-\[\d+(?:\.\d+)?px\]/g;
const srcFiles = () => listFiles(join(ROOT, 'src')).filter((f) => SRC_EXT.test(f));

test('src の text-[Npx] は基準値より増えない', () => {
  const hits = [];
  for (const f of srcFiles()) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      for (const m of line.matchAll(ARBITRARY_PX)) hits.push(`${f.slice(ROOT.length + 1)}:${i + 1} ${m[0]}`);
    });
  }
  assert.ok(hits.length <= BASELINE, `text-[Npx] が ${hits.length} 件（基準 ${BASELINE}）。globals.css の --text-px-N と text-px-N を使う:\n${hits.join('\n')}`);
});

test('検出の型: 値つきの px だけを数える', () => {
  const n = (s) => (s.match(ARBITRARY_PX) || []).length;
  assert.equal(n('text-[13px] md:text-[11px] !text-[12.5px]'), 3);
  assert.equal(n('@apply text-[13px];'), 1);
  assert.equal(n('text-[0.8rem] text-[#fff] text-[var(--x)] text-[clamp(1rem,2vw,2rem)] text-px-13'), 0);
});

const css = readFileSync(join(ROOT, 'src/styles/globals.css'), 'utf8');
const cnSrc = readFileSync(join(ROOT, 'src/lib/cn.ts'), 'utf8');
const cnSizes = () => cnSrc.match(/UI_TEXT_PX\s*=\s*\[([^\]]+)\]/)[1].split(',').map((s) => s.trim());

test('トークンは font-size だけ（行の高さを対にしない）', () => {
  assert.equal(/--text-px-\d+--/.test(css), false, '--text-px-N--line-height 等を足さない');
  for (const m of css.matchAll(/--text-px-(\d+):\s*([^;]+);/g)) assert.equal(m[2].trim(), `${m[1]}px`, `--text-px-${m[1]} は ${m[1]}px`);
});

test('cn.ts の UI_TEXT_PX は globals.css のトークンと同じ集合で、使う値はすべて定義済み', () => {
  const inCss = [...css.matchAll(/--text-px-(\d+):/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
  assert.deepEqual(cnSizes().map(Number).sort((a, b) => a - b), inCss);
  for (const f of srcFiles()) {
    for (const m of readFileSync(f, 'utf8').matchAll(/(?<![A-Za-z0-9_-])text-px-(\d+)/g)) {
      assert.ok(inCss.includes(Number(m[1])), `${f.slice(ROOT.length + 1)}: text-px-${m[1]} が globals.css に無い`);
    }
  }
});

test('cn は text-px-N を font-size として扱い、色を落とさない', async () => {
  const { extendTailwindMerge } = await import('tailwind-merge');
  const tm = extendTailwindMerge({ extend: { theme: { text: [{ px: cnSizes() }] } } });
  assert.equal(tm('text-px-13 text-(--ink)'), 'text-px-13 text-(--ink)');
  assert.equal(tm('text-sm text-px-13'), 'text-px-13');
  assert.equal(tm('text-px-13 text-px-12'), 'text-px-12');
});
