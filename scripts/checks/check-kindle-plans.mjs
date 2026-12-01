#!/usr/bin/env node
/**
 * Kindle の公開の予定（config/products.json の Kindle の行の plans）のうち、予定日を過ぎて済んでいないもの（公開漏れ）を出す（外部通信なし）。
 * 済んだかは planDone（出版＝審査中か販売中・販売停止＝販売停止・価格変更＝今の価格・それ以外は plans[].done）で決める。
 * 原稿の差し替えとセレクト加入は状態から分からないので、行ったら npm run product -- plan-done kindle-<id> <action> で done を書く。
 * 壁時計に依存するので CI ではなく週次の ops。読み手は土曜の週次レビューと週次計画（todo-planner の定常運用）。
 *
 * npm run check-kindle-plans — Kindle の公開の予定の遅れ（予定日を過ぎて済んでいない）で exit 1、予定 0 件は exit 2。今週（今日から 7 日）の予定も出す。--week は今週の予定と遅れの一覧だけ出して exit 0（週次計画の入力）。--month YYYY-MM はその月の予定を週ごとに数える（月次計画の入力）
 */
import { parseCliArgs } from '../lib/cli-args.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { KINDLE_PLAN_LABELS, loadKindleCatalog, planState, plansOf } from '../lib/kindle-catalog.mjs';
import { KDP_WEEKLY_NEW_TITLES, queueOutlook, usedSlots } from '../lib/kindle-schedule.mjs';

const args = parseCliArgs({ week: { type: 'boolean' }, month: { type: 'string' }, today: { type: 'string' } });
const today = args.today ?? todayJst();
const rows = [];
const books = loadKindleCatalog();
for (const b of books) for (const p of plansOf(b)) rows.push({ id: b.id, title: b.title, ...p, state: planState(b, p, today) });
rows.sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id.localeCompare(b.id));
const line = (r) => `  ${r.date} ${KINDLE_PLAN_LABELS[r.action] ?? r.action}${r.price ? ` ¥${r.price}` : ''}: ${r.id} ${r.title}`;
const overdue = rows.filter((r) => r.state === 'overdue');
const due = rows.filter((r) => r.state === 'due');

if (args.month) {
  const inMonth = rows.filter((r) => String(r.date).startsWith(args.month));
  const byWeek = {};
  for (const r of inMonth) (byWeek[r.date] ??= []).push(r);
  console.log(`check-kindle-plans --month ${args.month}: 予定 ${inMonth.length} 件（済み ${inMonth.filter((r) => r.state === 'done').length}・遅れ ${inMonth.filter((r) => r.state === 'overdue').length}）`);
  for (const [date, list] of Object.entries(byWeek).sort()) console.log(`  ${date} ${list.length} 件（済み ${list.filter((r) => r.state === 'done').length}）: ${list.map((r) => r.id).join(' ')}`);
} else {
  console.log(`check-kindle-plans: Kindle の予定 ${rows.length} 件を検査（済み ${rows.filter((r) => r.state === 'done').length}・今週 ${due.length}・遅れ ${overdue.length}）基準日 ${today}`);
  if (overdue.length) { console.log('[遅れ] 予定日を過ぎて済んでいない（行ったなら plan-done で記録・まだなら予定日を直す）'); overdue.forEach((r) => console.log(line(r))); }
  if (due.length) { console.log('[今週] 今日から 7 日の予定'); due.forEach((r) => console.log(line(r))); }
  console.log(`[枠] 今週（日曜 9 時にリセット）の新しい本は ${usedSlots(books, today)}/${KDP_WEEKLY_NEW_TITLES} 冊を使用`);
  console.log('[見通し] 系列ごとの未提出');
  for (const r of queueOutlook(books)) console.log(`  ${r.label}: ${r.count} 冊・最後 ${r.last}・期限 ${r.deadline}${r.late ? `・期限後 ${r.late} 冊` : ''}`);
  if (overdue.length) console.log('→ 出せなかった週があるときは npm run kindle-schedule -- --commit で予定を組み直す');
}
process.exitCode = args.week || args.month ? 0 : rows.length === 0 ? 2 : overdue.length ? 1 : 0;
