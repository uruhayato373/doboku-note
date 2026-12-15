#!/usr/bin/env node
/** 日次の実行漏れ検査。期日は backlog、繰り返す節目は収益カレンダーから引く。書き込みはしない。 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { TODO_ROOT, REPO_ROOT } from '../lib/repository-paths.mjs';
import { readDataset } from '../lib/dataset-io.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { addDays, isoWeekKey, weekPeriod } from '../lib/review-week.mjs';
import { backlogStatus } from '../lib/backlog-status.mjs';
import { buildGate } from '../lib/backlog-gate.mjs';
import { mapRevenueCalendar } from '../lib/revenue-calendar.mjs';

function scheduledIds(text) {
  const ids = new Set();
  let section;
  for (const line of text.split(/\r?\n/)) {
    if (/^#{1,2}\s/.test(line)) {
      section = line.match(/^##\s+(実行タスク|定常運用|手動キュー|承認待ち|期限確認)(?=$|[\s（(])/)?.[1];
    }
    if (!section || !line.startsWith('|')) continue;
    const [, keys, action] = line.split('|');
    if (!action?.trim()) continue;
    for (const key of keys.split(/[、,・\s]+/)) {
      const id = key.replaceAll('`', '');
      if (section === '定常運用' ? id.startsWith('revenue-calendar:') : /^DN-\d+$/.test(id)) ids.add(id);
    }
  }
  return ids;
}

export function weeklyExecution({ today, text, plan, entries, config, exams, registry, next = false }) {
  const status = backlogStatus(text, entries, today);
  const current = weekPeriod(isoWeekKey(today));
  const following = addDays(current.endDate, 1);
  const heading = plan.match(/^#\s+週間計画[^\n]*?(\d{4}-W\d{2})(?!\d)/m)?.[1];
  // 土日のレビューで翌週版に切り替わった場合も、今週末までの未完了分を落とさない。
  const rollover = today >= addDays(current.endDate, -1) && heading === isoWeekKey(following);
  const start = next || rollover ? following : current.startDate;
  const week = isoWeekKey(start);
  const end = weekPeriod(week).endDate;
  const { weekly } = buildGate(text, start);
  const tasks = [...weekly.overdue, ...weekly.dueSoon];
  const from = start > today ? today : start;
  const { events, errors } = mapRevenueCalendar(config, exams, datasetPath('config.revenue-calendar'), from, registry);
  if (!config?.targets?.length || errors.length) throw new Error(errors.map(e => e.message).join(' / ') || '収益カレンダーが空です');
  const revenue = events.filter(e => e.date >= from && e.date <= end).sort((a, b) => a.date.localeCompare(b.date));
  const planned = scheduledIds(plan);
  const issues = [];
  if (heading !== week) issues.push('週間計画の対象週を確認 ' + week);
  const rows = [
    ...tasks.map(t => ({ id: t.id, date: t.due, label: t.title })),
    ...revenue.map(({ id, date, label }) => ({ id, date, label })),
  ];
  for (const row of rows) {
    if (!planned.has(row.id)) issues.push('計画に未記載 ' + row.id + ' ' + row.date);
  }
  for (const c of status.due) if (c.due < today) issues.push('期日超過 ' + c.id + ' ' + c.due);
  for (const e of status.effects.pending) issues.push('効果判定待ち ' + e.id + ' ' + e.due);
  return { week, total: status.total, targets: config.targets.length, rows, issues };
}

function main() {
  const read = id => readDataset(REPO_ROOT, id);
  const report = weeklyExecution({
    today: todayJst(), next: process.argv.includes('--next'),
    text: readFileSync(join(TODO_ROOT, 'backlog.md'), 'utf8'),
    plan: readFileSync(join(TODO_ROOT, 'weekly.md'), 'utf8'),
    entries: read('state.dispatch-log').entries, config: read('config.revenue-calendar'),
    exams: read('config.exam-calendar'), registry: read('config.qualification-registry'),
  });
  console.log(report.week + ' 台帳 ' + report.total + ' 件・収益起点 ' + report.targets + ' 件を実検査、照合対象 ' + report.rows.length + ' 件');
  for (const r of report.rows) console.log(r.date, r.id, r.label);
  for (const issue of report.issues) console.error(issue);
  if (report.issues.length) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (error) {
    console.error('週間計画の検査不成立', error.message);
    process.exitCode = 2;
  }
}
