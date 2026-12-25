#!/usr/bin/env node
/**
 * compare-note-traffic.mjs — note の無料記事の閲覧・流入元・販売を、決めた期間ごとに並べる（DN-1491）。手元の記録を読むだけで、取得も書き込みもしない。
 *
 *   npm run compare-note-traffic -- --windows 2026-12-07..2026-12-13,2026-12-11..2026-12-17,2026-12-19..2026-12-25 --changed 2026-12-18 \
 *     --articles "技術士総監/筆記合格発表後にやること-無料,技術士建設部門/筆記合格発表後にやること-無料" --products tankan-oral-complete
 *
 * --articles は content/note からのフォルダ。販売は商品と資格の合計を別に出す。閲覧と販売は結びつかない（note は購入の前に読んだ記事を出さない）。
 * 期間が一致する取得が無ければ、その期間は「未取得」。取るのは運営者のログイン後に note-traffic-fetch --from --to --commit。
 * exit: 0 すべての期間を並べた / 1 未取得・途中の期間がある / 2 入力の誤り
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import matter from 'gray-matter';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { readDataset, readDatasetIf } from '../lib/dataset-io.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { overlappingPairs, trafficWindows } from '../lib/note-traffic-window.mjs';
import { classifySale, loadLineupConfig } from '../lib/product-lineup.mjs';
import { NOTE_CONTENT_ROOT, REPO_ROOT } from '../lib/repository-paths.mjs';
import { qualificationKey } from '../lib/sales-by-qualification.mjs';
import { canonicalizeProductId } from '../lib/sales-normalize.mjs';
import { salesByForm } from '../lib/sales-window.mjs';

const f = parseCliArgs({ windows: { type: 'string' }, changed: { type: 'string' }, articles: { type: 'string' }, products: { type: 'string', default: '' } });
const stop = (m) => { console.error(`[compare-note-traffic] 検査不成立: ${m}`); process.exit(2); };
const windows = String(f.windows ?? '').split(',').map((s) => {
  const m = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(s);
  if (!m || m[1] > m[2]) stop('--windows は YYYY-MM-DD..YYYY-MM-DD を , で並べる');
  return { label: s, startDate: m[1], endDate: m[2] };
});
const targets = String(f.articles ?? '').split(',').filter(Boolean).map((dir) => {
  const file = join(NOTE_CONTENT_ROOT, dir, 'article.md');
  if (!existsSync(file)) stop(`記事が無い: ${dir}`);
  const { title } = matter(readFileSync(file, 'utf8')).data;
  if (!title) stop(`題名が無い: ${dir}`);
  return { id: dir, title };
});
if (!targets.length) stop('--articles が空');
const products = f.products.split(',').filter(Boolean);
const known = new Map(readDataset(REPO_ROOT, 'config.products').products.map((p) => [p.id, p]));
const wrong = products.filter((id) => !known.has(id));
if (wrong.length) stop(`商品の id が無い: ${wrong.join(', ')}`);

const files = windows.map((w) => readDatasetIf(REPO_ROOT, 'note.traffic-period', { values: { from: w.startDate, to: w.endDate } })).filter(Boolean);
const rows = trafficWindows({ windows, files, targets, changed: f.changed, today: todayJst() });
const { sales, months } = readDataset(REPO_ROOT, 'note.sales');
const lineup = loadLineupConfig(REPO_ROOT);
const quals = [...new Set(products.map((id) => known.get(id).qualification))];
const sold = (window, include) => salesByForm({ sales, months, window, include, formOf: () => 'all' });
const show = (r) => `${r.total.count} 件 ${r.total.amountYen.toLocaleString('ja-JP')}円`;
const STATE = { blank: '「-」（note の画面で値なし）', absent: '行なし（題名の変更か未公開）', ambiguous: '同じ題名の記事が複数' };

const pairs = overlappingPairs(windows);
if (pairs.length) console.log(`同じ日を含む期間（足さない・前後として比べない）: ${pairs.map((p) => p.join(' と ')).join(' / ')}`);
for (const w of rows) {
  console.log(`\n## ${w.label}（${w.days}日）${w.mixed ? `　変更日 ${f.changed} を含み、前後が混ざる` : ''}`);
  if (w.state !== 'ok') console.log(`- 閲覧: ${w.state === 'running' ? '期間の途中' : '未取得'}`);
  else {
    console.log(`- 全記事の閲覧 ${w.total}　流入元: ${w.sources.map((s) => `${s.source} ${s.pv}`).join('・')}`);
    for (const a of w.articles) console.log(`- ${a.id}: ${a.state === 'ok' ? `閲覧 ${a.pageViews}・表示 ${a.impressions ?? '-'}` : STATE[a.state]}`);
  }
  const all = sold(w, () => true);
  console.log(`- 販売（${all.complete ? '確定' : `途中: ${all.unsettled.join('・')} が未確定。0 件は販売なしを意味しない`}）`);
  for (const id of products) console.log(`  - ${id}: ${show(sold(w, (s) => canonicalizeProductId(s.productId) === canonicalizeProductId(id)))}`);
  for (const q of quals) console.log(`  - 資格の合計 ${q}: ${show(sold(w, (s) => qualificationKey(classifySale(lineup, s.productId)) === q))}`);
}
const lacking = rows.filter((w) => w.state !== 'ok');
console.log(`\n[compare-note-traffic] 期間 ${rows.length}・閲覧あり ${rows.length - lacking.length}・未取得か途中 ${lacking.length}　記事 ${targets.length}`);
process.exit(lacking.length ? 1 : 0);
