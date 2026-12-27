#!/usr/bin/env node
/**
 * 通常動画の企画の一覧と公開台帳を照合する（外部通信なし）。
 * 計画にない動画・週の上限超え（公開・予約した本数）・試験日の公開を止める。企画は日付を持たず、棚の時期は目安なので検査しない。
 * exit: 0 違反なし / 1 違反あり / 2 検査不成立（対象 0 件）
 * --inventory で資格×型×状態の棚卸しを出す。--json で結果をそのまま出す。
 * --due は台本待ち・内容QAで止まった行のうち、期限（deadline）まで 21 日を切ったものだけを見て、あれば exit 1（週次の ops・DN-1069）。
 *
 * npm run check-youtube-plan — 通常動画の企画の一覧（config/channel-annual-plan.json）と公開台帳を照合。計画にない動画・週の上限超え（公開・予約した本数）で exit 1、対象 0 件は exit 2。--inventory で資格×型×状態の棚卸しを出す（予約済みは scheduled だけ・approved は在庫）。--due は期限のある企画の台本待ち・QA 停止が期限まで 21 日を切ると exit 1（週次の ops）。site-article の主CTAは targetPath で枠と照合する。要対応と採否待ちは exit に効かない
 */
import { parseCliArgs } from '../lib/cli-args.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { loadPlanAudit, loadScriptQueue } from '../lib/youtube-longform-plan.mjs';

const args = parseCliArgs({ inventory: { type: 'boolean' }, json: { type: 'boolean' }, due: { type: 'boolean' } });
const { plan, audit, inventory, publications } = loadPlanAudit(REPO_ROOT);

// --due は台本待ち・内容QAで止まった行のうち、期限まで 21 日を切ったものだけを見る。壁時計に依存するので週次の ops（DN-1069）
if (args.due) {
  const queue = loadScriptQueue(REPO_ROOT, plan, publications);
  const overdue = queue.filter((r) => r.overdue);
  console.log(`check-youtube-plan --due: 台本待ち ${queue.filter((r) => r.state === 'script').length} 本・QA で停止 ${queue.filter((r) => r.state === 'qa-blocked').length} 本を検査（うち期限のある企画 ${queue.filter((r) => r.deadline).length} 本）/ 期限が近い ${overdue.length} 本`);
  for (const r of overdue) console.log(`  [期限が近い] ${r.id}（${r.state === 'script' ? '台本待ち' : 'QA で停止'}）期限 ${r.deadline}：${r.title}`);
  process.exit(plan.entries.length === 0 ? 2 : overdue.length ? 1 : 0);
}

if (args.json) console.log(JSON.stringify({ audit, inventory }, null, 2));
else {
  console.log(`check-youtube-plan: 対象 ${audit.targets} 本 / 照合 ${audit.checked} 本 / 棚 ${audit.slots} / 企画 ${audit.planned} 本 / 週の上限の合計 ${audit.capacity} / 違反 ${audit.errors.length} 件 / 要対応 ${audit.warnings.length} 件 / 採否待ち ${audit.pending.length} 枠`);
  for (const line of audit.errors) console.error(`  違反: ${line}`);
  for (const line of audit.warnings) console.log(`  要対応: ${line}`);
  for (const line of audit.pending) console.log(`  採否待ち: ${line}`);
  if (args.inventory) {
    console.log('資格\t型\t公開済み\t予約済み\t在庫\t未制作\t停止');
    for (const r of inventory) console.log([r.exam, r.type, r.published, r.scheduled, r.stock, r.unbuilt, r.stopped].join('\t'));
  }
}
// 計画の作り直し中だけ、対象 0 本を認める。期限を過ぎたら検査不成立に戻す
const { rebuildUntil } = plan.cycle;
if (audit.targets === 0 && rebuildUntil && todayJst() <= rebuildUntil) console.log(`  判断待ち: 計画の作り直し中（期限 ${rebuildUntil}）。動画の行はまだ無い`);
else if (audit.targets === 0) process.exitCode = 2;
else if (audit.errors.length) process.exitCode = 1;
