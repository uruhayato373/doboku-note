import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

const tsx = (code) => execFileSync(process.execPath, [join(ROOT, 'node_modules/tsx/dist/cli.mjs'), '-e', code], { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });

test('DN-1372: 販売履歴に sales の配列が無いときは欠測（null）で、0 件の集計にしない', () => {
  const out = JSON.parse(tsx(`
    import { productSalesFrom } from './tools/admin-app/src/lib/sales.ts';
    const ok = productSalesFrom({ sales: [] });
    process.stdout.write(JSON.stringify({ missing: productSalesFrom({}), broken: productSalesFrom({ sales: 'x' }), empty: ok ? ok.articles.length : 'null' }));
  `));
  assert.equal(out.missing, null);
  assert.equal(out.broken, null);
  assert.equal(out.empty, 0, '配列が空なら計測済みの 0 件');
});
