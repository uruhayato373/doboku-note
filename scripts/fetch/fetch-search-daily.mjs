#!/usr/bin/env node
/**
 * fetch-search-daily.mjs — 検索の日別の履歴を取り、欠けた日を埋めて判定する（日次・Google は読み取りだけ・LLM なし）。
 *
 *   GSC: 日付 × 全体（byProperty）・端末・ページ。全地域・Web・確定値。速報（config.exam-day-pages の当日ページ）とそれ以外に分けて足す
 *        直近 7 日と前の 7 日の検索語×ページは組の比較だけに使い、検索語は保存しない
 *   GA4: 日付 × 訪問・イベント（全地域・除外なし・JST の前日まで）。直近は後から増えるので毎回取り直す
 *
 * 書く先: 台帳 gsc.daily・ga4.daily。欠けた日と直近 overlapDays 日だけを取り直し、取得に失敗した側は直前の記録を残す。
 * 週次の 7 日枠（gsc.reports の date）には触らない。判定は scripts/lib/search-monitor.mjs。
 *
 * Usage:
 *   npm run fetch-search-daily -- --dry-run   # 追加・変更になる日だけを表示（書かない）
 *   npm run fetch-search-daily                # 取得して書く
 *   npm run fetch-search-daily -- --full      # 履歴の先頭から取り直す（元の値の訂正があれば変更として出る）
 * GITHUB_OUTPUT があれば notify（open・worse・close・none）と open（継続中の件数）を書き、--alert-body <パス> へ通知文を書く。
 *
 * exit: 0 両方保存できた / 1 片方か両方の取得・保存に失敗 / 2 検査不成立（認証なし）
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadLocalEnv } from '../lib/local-env.mjs';
import { getAuth, fetchSearchAnalytics } from '../fetch-gsc-data/fetch-gsc-data.mjs';
import { ga4FromEnv, runReportAll } from '../lib/ga4-client.mjs';
import { addDays, calendarDate } from '../lib/gsc-date-range.mjs';
import { foldFragmentRows } from '../lib/gsc-fragment-fold.mjs';
import { normalizeTargetPath, parseLegacyRedirects } from '../lib/legacy-routes.mjs';
import { readDataset, readDatasetIf } from '../lib/dataset-io.mjs';
import { writeDataset } from '../lib/dataset-write.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { isCliEntry } from '../lib/cli-run.mjs';
import { buildGa4Days, buildGscDays, flashPathsOf, mergeDays, refetchRange } from '../lib/search-daily.mjs';
import { scopeLabeler } from '../lib/search-monitor-io.mjs';
import { comparePairs, incidentChanges, judge, renderJudgement } from '../lib/search-monitor.mjs';

const TAG = '[search-daily]';
/** 組の比較は判定の終端ごとに小さい集計だけを残す（週次と 90 日後の振り返りに足りる長さ） */
const KEEP_PAIRS = 120;

async function fetchGsc({ config, history, fetchedAt, full }) {
  const auth = getAuth();
  const flashPaths = flashPathsOf(readDataset(REPO_ROOT, 'config.exam-day-pages'));
  const routes = parseLegacyRedirects(readFileSync(join(REPO_ROOT, 'public/_redirects'), 'utf8'));
  const pathOf = (url) => normalizeTargetPath(url, routes);
  const get = async (startDate, endDate, effectiveDimensions, aggregationType) => {
    const r = await fetchSearchAnalytics(auth, { startDate, endDate, effectiveDimensions, all: true, aggregationType });
    if (r.meta.truncated) throw new Error(`GSC ${effectiveDimensions.join('×')} が打ち切られた`);
    return r.rows;
  };
  // 確定値だけを返す取得なので、返った最後の日が最新の確定日
  const probe = await get(addDays(calendarDate(), -10), calendarDate(), ['date'], 'byProperty');
  const end = probe.map((r) => r.keys[0]).sort().at(-1);
  if (!end) throw new Error('GSC の確定日が 1 日も返らない');
  const range = full
    ? { startDate: config.historyStart, endDate: end }
    : refetchRange(history, { start: config.historyStart, end, overlapDays: config.overlapDays, stale: (d) => flashPaths.some((p) => !(p in d.flash)) });
  const [property, devices, pages] = [
    await get(range.startDate, range.endDate, ['date'], 'byProperty'),
    await get(range.startDate, range.endDate, ['date', 'device'], 'byProperty'),
    await get(range.startDate, range.endDate, ['date', 'page'], 'auto'),
  ];
  const days = buildGscDays({ property, devices, pages }, { flashPaths, pathOf, fetchedAt });
  const n = config.windowDays;
  const week = async (e) => foldFragmentRows(await get(addDays(e, 1 - n), e, ['page', 'query'], 'auto'), { queryIndex: 1 });
  const pairs = { end, ...comparePairs(await week(addDays(end, -n)), await week(end), { ...config.pairs, ctr: config.ctr, exclude: new Set(flashPaths), pathOf }) };
  return { range, days, pairs };
}

async function fetchGa4({ config, history, fetchedAt, full }) {
  const { client, property } = ga4FromEnv();
  const end = addDays(todayJst(), -1);
  const { startDate, endDate } = full ? { startDate: config.historyStart, endDate: end } : refetchRange(history, { start: config.historyStart, end, overlapDays: config.overlapDays });
  const eventNames = Object.keys(config.events);
  const run = async (dimensions, metric, dimensionFilter) => {
    const r = await runReportAll(client, { property, dateRanges: [{ startDate, endDate }], dimensions: dimensions.map((name) => ({ name })), metrics: [{ name: metric }], ...(dimensionFilter ? { dimensionFilter } : {}) });
    if (r.truncated) throw new Error('GA4 の応答が打ち切られた');
    return r.rows;
  };
  const sessions = await run(['date', 'sessionSource', 'sessionDefaultChannelGroup'], 'sessions');
  const events = await run(['date', 'eventName', 'sessionSource', 'sessionDefaultChannelGroup'], 'eventCount', { filter: { fieldName: 'eventName', inListFilter: { values: eventNames } } });
  if (!sessions.length) throw new Error('GA4 の訪問が 0 行');
  return { range: { startDate, endDate }, days: buildGa4Days({ sessions, events }, { eventNames, organicSources: config.organicSources, fetchedAt }) };
}

export async function collect({ dryRun = false, full = false, fetchers = { gsc: fetchGsc, ga4: fetchGa4 }, root = REPO_ROOT, now = new Date() } = {}) {
  const config = readDataset(root, 'config.search-monitor');
  const fetchedAt = now.toISOString();
  const read = () => ({ gsc: readDatasetIf(root, 'gsc.daily'), ga4: readDatasetIf(root, 'ga4.daily'), decisions: readDatasetIf(root, 'gsc.search-decisions') });
  const before = read();
  const errors = [];
  for (const source of ['gsc', 'ga4']) {
    const id = `${source}.daily`;
    try {
      const got = await fetchers[source]({ config, history: before[source], fetchedAt, full });
      const m = mergeDays(before[source], got.days);
      const list = (xs) => (xs.length > 12 ? `${xs[0]}〜${xs.at(-1)} の ${xs.length} 日` : xs.join('・') || 'なし');
      console.log(`${TAG} ${source}: 取得 ${got.range.startDate}〜${got.range.endDate}（${got.days.length} 日）/ 追加 ${list(m.added)} / 変更 ${list(m.changed)} / 同じ ${m.unchanged} 日`);
      if (dryRun) continue;
      const pairs = got.pairs ? { pairs: [...(before.gsc?.pairs ?? []).filter((p) => p.end !== got.pairs.end), got.pairs].sort((a, b) => a.end.localeCompare(b.end)).slice(-KEEP_PAIRS) } : {};
      writeDataset(root, id, { schemaVersion: 1, fetchedAt, days: m.days, ...pairs });
      // 保存は成功しても読めない形なら失敗にする
      const saved = readDataset(root, id);
      if (got.days.some((d) => !saved.days.some((s) => s.date === d.date))) throw new Error('書いた日を読み直せない');
    } catch (e) {
      errors.push(source);
      const message = String(e?.message ?? e);
      console.error(`${TAG} ${source}: 失敗（直前の記録を残す）— ${/credentials|KEY_PATH/.test(message) ? '認証情報が無い' : message.slice(0, 200)}`);
    }
  }
  const after = read();
  const prevEnd = before.gsc?.days.at(-1)?.date;
  const judged = judge(after, config, { now });
  const previous = prevEnd ? judge(before, config, { now, end: prevEnd }).incidents : [];
  return { errors, judged, changes: dryRun ? [] : incidentChanges(previous, judged.incidents) };
}

/** 通知の要否。悪化と発生は知らせ、継続中に毎日は知らせない */
export function notifyPlan(changes, openCount) {
  const types = changes.map((c) => c.type);
  if (types.includes('opened')) return 'open';
  if (types.includes('worsened')) return 'worse';
  if (types.includes('closed') && openCount === 0) return 'close';
  return 'none';
}

async function main() {
  loadLocalEnv();
  const opts = parseCliArgs({ 'dry-run': { type: 'boolean' }, full: { type: 'boolean' }, 'alert-body': { type: 'string' } });
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH || !process.env.GA4_PROPERTY_ID) {
    console.error(`${TAG} 検査不成立: GOOGLE_SERVICE_ACCOUNT_KEY_PATH / GA4_PROPERTY_ID が無い`);
    return 2;
  }
  const { errors, judged, changes } = await collect({ dryRun: opts.dryRun, full: opts.full });
  const text = renderJudgement(judged, scopeLabeler(REPO_ROOT));
  console.log(text);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `notify=${notifyPlan(changes, judged.open.length)}\nopen=${judged.open.length}\n`);
  if (opts.alertBody) writeFileSync(opts.alertBody, `${text}\n`);
  return errors.length ? 1 : 0;
}

if (isCliEntry(import.meta.url)) process.exitCode = await main();
