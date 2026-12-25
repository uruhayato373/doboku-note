#!/usr/bin/env node
// ci-stats — GitHub Actions の直近の実行を数える（成功・取消・失敗、所要時間、develop が赤だった時間、落ちた検査）。
//
//   npm run ci:stats                    # 直近 200 件
//   npm run ci:stats -- --limit 500     # 件数を変える
//   npm run ci:stats -- --days 7      # 直近 7 日（最大 1,000 件。上限に当たったら期間が欠けたと出す）
//   npm run ci:stats -- --failures      # develop で落ちた実行のログから、落ちた検査の id も数える（実行 1 件ごとに gh を呼ぶ）
//
// 読み手: CI・pre-commit・デプロイの構成を変えた人が、変更の前後を同じ数え方で比べる。
// exit: 0 集計できた / 2 検査不成立（gh が使えない・実行が 0 件）
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { failedCheckIds, failedSteps, gateTimeline, outcomeTotals, summarizeRuns } from '../lib/ci-stats.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const GATE = 'Pre-merge check (quality audit + build)';
const args = parseCliArgs({ limit: { type: 'integer', default: 200 }, days: { type: 'integer' }, failures: { type: 'boolean' } });
const limit = args.days ? 1000 : args.limit;
const since = args.days ? new Date(Date.now() - args.days * 86400000).toISOString().slice(0, 19) + 'Z' : null;

function gh(ghArgs) {
  return spawnSync('gh', ghArgs, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

const FIELDS = 'databaseId,attempt,workflowName,event,headBranch,status,conclusion,createdAt,startedAt,updatedAt';
const listRuns = (extra = []) => gh(['run', 'list', '--limit', String(limit), ...(since ? ['--created', `>=${since}`] : []), ...extra, '--json', FIELDS]);
const list = listRuns();
if (list.status !== 0) {
  console.error(`[ci-stats] 検査不成立: gh run list が失敗: ${(list.stderr || '').trim().slice(-300)}`);
  process.exitCode = 2;
} else {
  const runs = JSON.parse(list.stdout);
  if (!runs.length) {
    console.error('[ci-stats] 検査不成立: 実行が 0 件');
    process.exitCode = 2;
  } else {
    const fmt = (n) => (n == null ? '-' : n.toFixed(1));
    console.log(`[ci-stats] 実行 ${runs.length} 件（${runs.at(-1).createdAt} 〜 ${runs[0].createdAt}）`);
    for (const g of summarizeRuns(runs)) {
      const parts = Object.entries(g.conclusions).map(([k, v]) => `${k} ${v}`).join(' / ');
      console.log(`  ${String(g.total).padStart(4)}  ${g.key}  ${parts}  成功の中央値 ${fmt(g.medianMin)} 分・最大 ${fmt(g.maxMin)} 分`);
    }

    if (since && runs.length === limit) console.log(`[ci-stats] 上限 ${limit} 件に当たった。${args.days} 日分はそろっていない（下の数は ${runs.at(-1).createdAt} から）`);
    const o = outcomeTotals(runs);
    console.log(`[ci-stats] 結論: 成功 ${o.success} / 失敗 ${o.failure} / 取消 ${o.cancelled} / 見送り ${o.skipped} / 実行中 ${o.running} / その他 ${o.other}。失敗率 ${o.failureRate == null ? '-' : (o.failureRate * 100).toFixed(1)}%（失敗 ÷ 成功＋失敗）`);
    console.log(`[ci-stats] やり直した実行 ${o.retried} 件（うちやり直して通った ${o.passedOnRetry} 件。失敗には数えていない）`);

    // 全 workflow の一覧は 1,000 件で切れる（4 日ほど）。赤い時間は期間がそろわないと比べられないので、ゲートだけ別に取る
    const gateList = since ? listRuns(['--workflow', 'ci.yml', '--branch', 'develop']) : null;
    if (gateList && gateList.status !== 0) console.log('[ci-stats] ゲートだけの一覧を取れなかった。下の赤い時間は、上の一覧の期間だけの値');
    const t = gateTimeline(gateList?.status === 0 ? JSON.parse(gateList.stdout) : runs, { workflowName: GATE });
    console.log(`[ci-stats] develop のゲート ${t.total} 回: 成功 ${t.count.success} / 取消 ${t.count.cancelled} / 失敗 ${t.count.failure} / その他 ${t.count.other}`);
    console.log(`[ci-stats] develop が赤だった時間: ${fmt(t.redMin)} 分${t.openRed ? '（最後の実行が赤のまま）' : ''}（${t.from ?? '-'} 〜 ${t.to ?? '-'}）`);
    if (t.from) {
      const days = (new Date(t.to) - new Date(t.from)) / 86400000;
      if (days >= 1) console.log(`[ci-stats] 赤い時間の 1 日平均: ${fmt(t.redMin / days)} 分（${days.toFixed(1)} 日）`);
    }

    if (args.failures && t.failed.length) {
      const byCheck = new Map();
      let unread = 0;
      for (const id of t.failed) {
        const log = gh(['run', 'view', String(id), '--log-failed']);
        let ids = log.status === 0 ? failedCheckIds(log.stdout) : [];
        if (!ids.length) {
          const jobs = gh(['run', 'view', String(id), '--json', 'jobs']);
          ids = jobs.status === 0 ? failedSteps(JSON.parse(jobs.stdout).jobs) : [];
        }
        if (!ids.length) unread += 1;
        for (const check of ids) byCheck.set(check, (byCheck.get(check) || 0) + 1);
      }
      console.log(`[ci-stats] 落ちた検査（失敗 ${t.failed.length} 回のうち原因を読めた ${t.failed.length - unread} 回。検査名が無い実行は、落ちた job と手順の名前）`);
      for (const [check, n] of [...byCheck].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${check}`);
    }
  }
}
