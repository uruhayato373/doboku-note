#!/usr/bin/env node
/**
 * record-search-decision.mjs — 検索の日次監視の案件に、担当・次の行動・再判定日（または季節差としての解除）を追記する。
 *
 * 案件そのものは日別の履歴から毎回作り直すので、ここには人の裁定だけを残す（台帳 gsc.search-decisions・追記のみ）。
 * 週次レビューが、開いている案件ごとに 1 件書く。解除（--close）は根拠を --reason に書く。
 *
 * Usage:
 *   npm run record-search-decision -- --incident search-drop-2026-12-10 --owner 検索担当 --action "…" --next 2026-12-28 \\
 *     --measured "…" --reason "…" [--hypothesis "…"] [--unknown "…"] [--backlog DN-0000] [--end 2026-12-21] [--close] [--commit]
 * --commit が無ければ書く中身を表示するだけ。exit: 0 / 1 引数か案件が不正
 */
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { writeDataset } from '../lib/dataset-write.mjs';
import { judge } from '../lib/search-monitor.mjs';
import { loadSearchMonitor } from '../lib/search-monitor-io.mjs';

const text = { type: 'string' };
const o = parseCliArgs({ incident: text, owner: text, action: text, next: text, measured: text, reason: text, hypothesis: text, unknown: text, backlog: text, end: text, close: { type: 'boolean' }, commit: { type: 'boolean' } });
const lacking = ['incident', 'owner', 'action', 'next', 'measured', 'reason'].filter((k) => !o[k]?.trim());
const { config, ...input } = loadSearchMonitor(REPO_ROOT);
const judged = judge(input, config, { end: o.end ?? null });
const incident = judged.open.find((i) => i.id === o.incident);

if (lacking.length) { console.error(`足りない引数: ${lacking.map((k) => `--${k}`).join(' ')}`); process.exitCode = 1; }
else if (!incident) { console.error(`${judged.end} の時点で開いている案件に ${o.incident} が無い（開いている案件: ${judged.open.map((i) => i.id).join('・') || 'なし'}）`); process.exitCode = 1; }
else {
  const decision = { incidentId: o.incident, decidedAt: new Date().toISOString(), decidedForEnd: judged.end, owner: o.owner, action: o.action, nextCheckDate: o.next, backlog: o.backlog ?? null, measured: o.measured, hypothesis: o.hypothesis ?? null, unknown: o.unknown ?? null, close: Boolean(o.close), reason: o.reason };
  console.log(JSON.stringify(decision, null, 2));
  if (o.commit) {
    writeDataset(REPO_ROOT, 'gsc.search-decisions', { schemaVersion: 1, decisions: [...(input.decisions?.decisions ?? []), decision] });
    console.log('記録した');
  } else console.log('書いていない（--commit で記録）');
}
