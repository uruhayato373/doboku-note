#!/usr/bin/env node
/**
 * check-search-monitor.mjs — 検索の日次監視の判定を読む（読み取りだけ・外部 API なし・依存ゼロ）。
 *
 * 週次・月次レビューの点検と、日次の運用アラート（--data。取得の停止・保存の欠けだけ）が使う。
 * 検索が悪化しただけでは運用アラートを赤にしない（悪化の通知は日次の取得が channel search-monitor へ出す）。
 *
 * Usage:
 *   npm run check-search-monitor                       # 最新の確定日で判定
 *   npm run check-search-monitor -- --end 2026-12-11   # その確定日の時点で判定
 *   npm run check-search-monitor -- --replay 84        # 直近 84 終端の判定の一覧（しきい値の見直し）
 *   npm run check-search-monitor -- --monthly           # 28 日対前 28 日と案件（月次レビューの節）
 *   npm run check-search-monitor -- --data             # データの欠け・取得の停止だけ
 *   npm run check-search-monitor -- --json
 * exit: 0 正常・注意だけ / 1 要調査の案件か計測の停止がある（--data はデータの異常）/ 2 検査不成立（履歴が無い・比べられない）
 */
import { writeSync } from 'node:fs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { evaluateEnd, judge, renderJudgement } from '../lib/search-monitor.mjs';
import { renderMonthlySearch } from '../lib/search-review-section.mjs';
import { loadSearchMonitor, scopeLabeler } from '../lib/search-monitor-io.mjs';

/** 判定 → 終了コード。--data はデータの異常だけを見る */
export function exitCodeOf(judged, { data = false } = {}) {
  if (!judged.end) return 2;
  if (data) return judged.data.issues.length ? 1 : 0;
  if (judged.open.length || judged.stopped.length) return 1;
  return judged.broken ? 2 : 0;
}

const f = (v, d = 1) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(d)}`);

function main() {
  const opts = parseCliArgs({ end: { type: 'string' }, replay: { type: 'string' }, data: { type: 'boolean' }, monthly: { type: 'boolean' }, json: { type: 'boolean' } });
  const { config, ...input } = loadSearchMonitor(REPO_ROOT);
  const judged = judge(input, config, { end: opts.end ?? null });
  if (opts.replay) {
    const dates = (input.gsc?.days ?? []).map((d) => d.date).slice(-Number(opts.replay));
    console.log('終端 | 全体の順位差 | 速報以外の順位差 | 速報以外のクリック% | 表示% | 注意 | 要調査の条件 | 案件');
    for (const end of dates) {
      const e = evaluateEnd(input.gsc, end, config);
      const incident = judged.incidents.find((i) => i.firstEnd <= end && (!i.resolvedEnd || i.resolvedEnd >= end));
      console.log(e.comparable ? [end, f(e.all.positionDelta, 2), f(e.regular.positionDelta, 2), f(e.regular.clicksPct), f(e.regular.impressionsPct), [...new Set(e.notices.map((n) => n.kind))].join(',') || '-', e.hit ? '該当' : '-', incident && end >= incident.openedEnd ? incident.id : '-'].join(' | ') : `${end} | 判定できない（欠け ${e.missing.length} 日）`);
    }
    console.log(`検査した終端 ${dates.length}`);
  } else if (opts.monthly && judged.end) console.log(renderMonthlySearch(judged, input.gsc, scopeLabeler(REPO_ROOT)));
  else if (opts.json) writeSync(1, `${JSON.stringify(judged, null, 2)}\n`);
  else if (opts.data) {
    console.log(`[check-search-monitor] データ: GSC 最終 ${judged.data.gsc.last ?? '—'}・GA4 最終 ${judged.data.ga4.last ?? '—'}・検査 ${config.data.checkDays} 日ずつ・異常 ${judged.data.issues.length} 件`);
    for (const i of judged.data.issues) console.log(`- [${i.source}] ${i.detail}`);
  } else console.log(renderJudgement(judged, scopeLabeler(REPO_ROOT)));
  return exitCodeOf(judged, opts);
}

if (isCliEntry(import.meta.url)) process.exitCode = main();
