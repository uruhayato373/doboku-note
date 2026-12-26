#!/usr/bin/env node
/**
 * report-lineup-gaps.mjs — 商品の正本の全件を照合し、残りの順（次の試験日が近い順）と適用外の理由を出す（H7）。書き込みなし。
 *
 *   npm run report-lineup-gaps             # 残りの順と適用外の件数
 *   npm run report-lineup-gaps -- --all    # 全商品の行
 *   npm run report-lineup-gaps -- --json
 * exit: 0 / 2 = 商品が 0 件（検査不成立）
 */
import { readDataset } from '../lib/dataset-io.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { lineupGaps, renderLineupGaps } from '../lib/lineup-gaps.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const args = parseCliArgs({ all: { type: 'boolean' }, json: { type: 'boolean' } });
const today = todayJst();
const result = lineupGaps({
  products: readDataset(ROOT, 'config.products').products,
  calendar: readDataset(ROOT, 'config.exam-calendar'),
  priority: readDataset(ROOT, 'config.business-direction').qualifications.map((q) => q.id),
  today,
});
if (!result.total) {
  console.error('[report-lineup-gaps] 検査不成立: 商品が 0 件');
  process.exit(2);
}
console.log(args.json ? JSON.stringify(result, null, 2) : renderLineupGaps(result, { today, all: args.all }));
