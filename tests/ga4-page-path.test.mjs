// GA4 の pagePath が最初のページのまま残る不具合（DN-1472）の戻りを止める。
// page_path を config に渡すと、その値が訪問の最後まで送られ、移動後の閲覧とクリックが入口のページに付く。
// 移動時の page_view は GA4 の拡張計測が送るので、config / page_view を自分で送り直すと効かないか二重になる。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const files = readdirSync(join(REPO_ROOT, 'src'), { recursive: true })
  .filter((f) => /\.(tsx?|mjs)$/.test(f))
  .map((f) => ({ f, src: readFileSync(join(REPO_ROOT, 'src', f), 'utf8') }));
const matching = (re) => files.filter(({ src }) => re.test(src)).map(({ f }) => f);

test('page_path を GA4 へ渡さない', () => {
  assert.ok(files.length > 100, `検査対象が少なすぎる: ${files.length}`);
  assert.deepEqual(matching(/\bpage_path["']?\s*:/), []);
});

test('config は最初の 1 回だけ・page_view は自分で送らない', () => {
  assert.deepEqual(matching(/gtag\(\s*["']config["']/).map((f) => f.split(/[\\/]/).pop()), ['GoogleAnalytics.tsx']);
  assert.deepEqual(matching(/(?:action:|["']event["'],)\s*["']page_view["']/), []);
});
