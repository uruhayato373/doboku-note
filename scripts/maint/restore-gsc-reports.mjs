#!/usr/bin/env node
/**
 * restore-gsc-reports.mjs — data/gsc/reports/ の枠のうち、条件の違う取得で上書きされたものを Git の履歴の正本で戻す。
 *
 * 同じ日のファイルの履歴を新しい順に見て、正本の取得条件（scripts/lib/report-contract.mjs）を満たす枠を探す。
 * 取得時刻（stamp・fetchedAt）は元のまま書くので、復元した日を取得日と偽らない。ほかの枠は触らない。
 * 上書きした版は Git の履歴に残る。履歴に正本が無い枠は欠測として一覧に出す（読み手は report-contract により使わない）。
 * 罠: 浅い clone では履歴が見えず「正本なし」になる（CI では使わない・手元の全履歴で回す）。
 *
 * Usage:
 *   npm run restore-gsc-reports             # 確認だけ（書かない）
 *   npm run restore-gsc-reports -- --commit # 書き込む（git の commit はしない）
 * exit: 0 正常（戻すものが無い場合を含む）/ 2 検査不成立（レポートのファイルが 0 件）
 */
import { execFileSync } from 'node:child_process';
import { datasetFiles } from '../lib/datasets.mjs';
import { readJson, writeJson } from '../lib/json-io.mjs';
import { reportIdOf } from '../lib/metric-reports.mjs';
import { gscContractIssues } from '../lib/report-contract.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';

/** 枠ごとに履歴の版（新しい順）から正本を選ぶ（純関数）。versions は { sha, day } */
export function planRestore(day, versions) {
  const plan = [];
  for (const [section, report] of Object.entries(day.reports ?? {})) {
    const id = reportIdOf('gsc', section);
    const issues = gscContractIssues(id, report);
    if (!issues.length) continue;
    const valid = versions.filter((v) => {
      const r = v.day?.reports?.[section];
      return r?.rows?.length && !gscContractIssues(id, r).length;
    });
    // 同じ期間の版を優先する。無ければ同じ日の朝の取得（期間が 1 日ずれる）を使い、期間の違いを表示する
    const hit = valid.find((v) => {
      const m = v.day.reports[section].meta;
      return m?.startDate === report.meta?.startDate && m?.endDate === report.meta?.endDate;
    }) ?? valid[0];
    plan.push({ section, issues, sha: hit?.sha ?? null, report: hit?.day.reports[section] ?? null, rows: report.rows.length });
  }
  return plan;
}

const git = (args) => execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });

function main() {
  const { commit } = parseCliArgs({ commit: { type: 'boolean' } });
  const files = datasetFiles(REPO_ROOT, 'gsc.reports');
  if (!files.length) { console.error('[restore-gsc-reports] レポートが 0 件（検査不成立）'); return 2; }
  let restored = 0;
  let missing = 0;
  for (const file of files) {
    const day = readJson(REPO_ROOT, file);
    if (!planRestore(day, []).length) continue;
    const versions = git(['log', '--format=%h', '--', file]).split('\n').filter(Boolean).map((sha) => {
      try { return { sha, day: JSON.parse(git(['show', `${sha}:${file}`])) }; } catch { return { sha, day: null }; }
    });
    let changed = false;
    for (const p of planRestore(day, versions)) {
      if (!p.report) { missing += 1; console.log(`欠測  ${file}#${p.section}: ${p.issues.join('・')} — 履歴に正本なし`); continue; }
      restored += 1;
      console.log(`${commit ? '復元' : '予定'}  ${file}#${p.section}: ${p.rows} 行 → ${p.report.rows.length} 行（${p.sha}・取得 ${p.report.stamp}・期間 ${p.report.meta.startDate}〜${p.report.meta.endDate}${p.report.meta.endDate === day.reports[p.section].meta.endDate ? '' : `／上書きした版は〜${day.reports[p.section].meta.endDate}`}）`);
      day.reports[p.section] = p.report;
      changed = true;
    }
    if (commit && changed) writeJson(REPO_ROOT, file, day, { compact: true });
  }
  console.log(`[restore-gsc-reports] 検査 ${files.length} ファイル / ${commit ? '復元' : '復元予定'} ${restored} 枠 / 正本なし ${missing} 枠${commit || !restored ? '' : '（--commit で書く）'}`);
  return 0;
}

if (isCliEntry(import.meta.url)) process.exitCode = main();
