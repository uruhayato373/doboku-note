#!/usr/bin/env node
/**
 * report-kindle-split.mjs — 建設部門二次の Kindle の分冊を、科目ごとの受取（今までの本＋単年の本＋分冊の合計）で比べる（DN-1392）。
 *
 *   npm run report-kindle-split                    # 施工計画（c-06）と土質及び基礎（c-04）
 *   npm run report-kindle-split -- --subjects c-06,c-04,c-01
 *
 * 読むのは手元の台帳（kdp.royalties・config.products）だけ。取り直しは運営者のログイン後に weekly-collect --only kdp。
 * 金額は Amazon の推計を含む。読み放題（KENP）は「うち既読分」で併記し、note の売上は混ぜない（note は npm run product-sales）。
 * exit: 0 出せた / 2 検査不成立（台帳が読めない・本の行の和が月の合計と合わない）
 */
import { parseCliArgs } from '../lib/cli-args.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { loadKindleCatalog } from '../lib/kindle-catalog.mjs';
import { splitReport, SPLIT_BASE_MONTHS } from '../lib/kindle-split.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const args = parseCliArgs({ subjects: { type: 'string', default: 'c-06,c-04' } });
const yen = (n) => (n == null ? '欠測' : `${Math.round(n).toLocaleString('en-US')}円`);
const { months } = readDataset(REPO_ROOT, 'kdp.royalties');
const r = splitReport({ months, books: loadKindleCatalog(REPO_ROOT), subjects: args.subjects.toLowerCase().split(','), today: todayJst() });

// 本の行を足した額と月の合計は、Amazon の端数で数円ずれる。それを超えるずれは行の取りこぼし
const off = r.rows.filter((x) => x.total == null || Math.abs(x.sum - x.total) > 10);
console.log(`[kindle-split] ${r.rows.length} か月を集計。本の行の和と月の合計: 一致 ${r.rows.length - off.length} / 不一致 ${off.length}`);
if (!r.rows.length || off.length) {
  console.error(`[kindle-split] 検査不成立: ${off.map((x) => `${x.month} 行の和 ${x.sum}・合計 ${x.total}`).join(' / ') || '記録が 0 か月'}`);
  process.exit(2);
}
for (const s of r.subjects) {
  console.log(`\n■ ${s.id}　${s.verdict}　令和6〜8年度 ${s.live.r0608 ?? '未発売'}・令和3〜5年度 ${s.live.r0305 ?? '未発売'}`);
  console.log(`  分ける前の月平均（${SPLIT_BASE_MONTHS[0]}〜${SPLIT_BASE_MONTHS.at(-1)}）: ${yen(s.baseMean)}`);
  for (const m of r.rows) {
    const x = m.subjects[s.id];
    const volumes = x ? Object.entries(x.volumes).map(([v, n]) => `${v === 'whole' ? '今までの本' : v} ${yen(n)}`).join('・') : '行なし';
    console.log(`  ${m.month}${m.estimated ? '（未確定）' : ''}　${yen(x?.royalty ?? 0)}（うち既読分 ${yen(x?.kenp ?? 0)}）　${volumes}`);
  }
}
console.log(`\n■ 比べる相手（分冊がまだ売られていない科目 ${r.controls.length}）の月平均`);
for (const m of r.rows) {
  const sum = r.controls.reduce((n, id) => n + (m.subjects[id]?.royalty ?? 0), 0);
  console.log(`  ${m.month}${m.estimated ? '（未確定）' : ''}　${yen(r.controls.length ? sum / r.controls.length : null)}`);
}
