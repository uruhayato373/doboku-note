#!/usr/bin/env node
/**
 * build-weekly-review-draft.mjs — 週次レビュー（/weekly-review）のうち、機械で決まる節を先に集めて下書きにする。
 *
 * なぜ: 2026-W40 の週次レビューが 1 週抜けた。原因は (1) 土曜に対話セッションを開かないと何も始まらない、
 * (2) fetch-metrics の書き戻しが 10/7 から止まっていたのにレビューを開くまで誰も気づかなかった、の 2 つ。
 * 土曜の Mac（scripts/scheduled/weekly-review.sh）が収集の後にこれを回し、ヘッドレスの Claude は判断の節（トリアージ・関門・申し送り）だけを書く。
 * 2026-10-10〜10-25 は金曜の CI（weekly-review-draft.yml）でも回していたが、土曜に作り直すので使われておらず外した（DN-0849）。
 * 材料の欠けは取得元（fetch-metrics など）が自分の Issue に出す。
 *
 * 集めるもの（すべてオフライン。GitHub の Issue だけ gh を使う）: 計測ダイジェスト（W−1）・資格別 KPI（W−1 窓と前週）・
 * ダイジェストの未処分・実験の期限・点検と Issue・バックログの関門と健全性・検索の改善候補・PSI と実ユーザー計測・
 * build 後 SEO スキャン（check-seo-build の件数と前週比）・
 * SNS 流入（business.weekly の sns）・その週の YouTube の公開（コンテンツ台帳）・YouTube の成績と判断の欄（youtube.analytics）・収益カバレッジ（coverage-latest.md の要約）・
 * note 同期・X 予約キュー・ココナラ取引・売上台帳の当月行。
 *
 * Usage:
 *   node scripts/build/build-weekly-review-draft.mjs                # 今週（JST の今日を含む ISO 週）の下書きを書く
 *   node scripts/build/build-weekly-review-draft.mjs --week 2026-W42
 *   node scripts/build/build-weekly-review-draft.mjs --print        # 書かずに Markdown を stdout へ
 *   node scripts/build/build-weekly-review-draft.mjs --check        # 書かずに材料の有無だけ確かめる（完走確認）
 *
 * 書き先: 台帳の state.weekly-review-draft（最新 1 本を上書き。履歴は git）
 * exit: 0 必須の材料がそろった / 1 必須の材料が欠けた（下書きは欠けを明記して書く）/ 2 検査不成立（引数・週の不正）
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { isoWeekKey, reviewWeekOfDay, reviewWindowOfWeek, weekPeriod } from '../lib/review-week.mjs';
import { datasetFiles, datasetPath } from '../lib/datasets.mjs';
import { readDataset, readDatasetIf, readLatest } from '../lib/dataset-io.mjs';
import { renderSeoBuildSection } from '../lib/seo-build-summary.mjs';
import { qualificationRank, qualificationShortLabel } from '../lib/qualification-names.mjs';
import { loadRegistry } from '../lib/qualification-registry.mjs';
import { loadMonthReceipts } from '../lib/net-receipts-ledger.mjs';
import { shiftMonth } from '../lib/net-receipts.mjs';
import { runCheckedCommand, commandTimeoutMs } from '../lib/check-execution.mjs';
import { loadRegistry as loadContentRegistry } from '../lib/content-registry.mjs';
import { judge } from '../lib/search-monitor.mjs';
import { loadSearchMonitor, scopeLabeler } from '../lib/search-monitor-io.mjs';
import { renderSearchReviewSection, SEARCH_SECTION } from '../lib/search-review-section.mjs';
import { lastChangeOfPage } from '../lib/page-last-change.mjs';
import { renderCoverageSection, renderSnsInflowSection, renderYoutubeWeekSection } from '../lib/weekly-draft-sections.mjs';
import { youtubePublications } from '../lib/registry-youtube-view.mjs';
import { loadPlanAudit } from '../lib/youtube-longform-plan.mjs';
import { pickYoutubeWeek, renderYoutubeResultsSection, stockCandidates, YOUTUBE_SECTION } from '../lib/youtube-week-results.mjs';
import { loadChannelStock, renderStockSection, STOCK_SECTION } from '../lib/channel-stock.mjs';

const TAG = '[weekly-review-draft]';
const args = parseCliArgs({ week: { type: 'string' }, print: { type: 'boolean' }, check: { type: 'boolean' } });

const week = args.week ?? reviewWeekOfDay(todayJst());
let period;
try { period = weekPeriod(week); } catch { period = null; }
if (!period) { console.error(`${TAG} 検査不成立: 週の指定が不正（${week}）`); process.exit(2); }
// 回（レビューの週）が振り返る期間と、その前の週（前週比の基準）。換算は review-week.mjs
const windowPeriod = reviewWindowOfWeek(week);
const windowWeek = isoWeekKey(windowPeriod.startDate);
const prevWindow = reviewWindowOfWeek(windowWeek);

/** 1 本のコマンドを回す。失敗しても止めず、rc と出力を残す（欠けは下書きに「未取得」と書く） */
async function run(id, cmd, cmdArgs, { json = false, timeoutMs = 180_000 } = {}) {
  const r = await runCheckedCommand(cmd, cmdArgs, { cwd: REPO_ROOT, timeoutMs });
  // stderr-only checks still need their verdict in the draft; JSON requires valid stdout.
  const out = r.stdout.trim() || (json ? '' : r.stderr.trim());
  let data = null;
  if (json) { try { data = JSON.parse(out); } catch { data = null; } }
  const status = json && !data ? 'inconclusive' : r.status;
  return { status, durationMs: r.durationMs, monoMs: r.monoMs, sleptMs: r.sleptMs, id, command: [cmd, ...cmdArgs].join(' '), rc: r.exitCode ?? -1, out, err: r.stderr.trim(), data };
}
const node = (id, script, a = [], o) => run(id, 'node', [script, ...a], o);

const R = {
  auth: await node('auth', 'scripts/checks/check-auth-freshness.mjs'),
  digest: await node('digest', 'scripts/build/build-growth-digest.mjs', ['--print']),
  business: await node('business', 'scripts/reports/business-review.mjs', ['report', '--start', windowPeriod.startDate, '--end', windowPeriod.endDate, '--json'], { json: true }),
  businessPrev: await node('businessPrev', 'scripts/reports/business-review.mjs', ['report', '--start', prevWindow.startDate, '--end', prevWindow.endDate, '--json'], { json: true }),
  triage: await node('triage', 'scripts/search/growth-triage.mjs', ['list', '--json'], { json: true }),
  experiments: await node('experiments', 'scripts/checks/check-experiment-due.mjs', ['--json'], { json: true }),
  checks: await node('checks', 'scripts/ops/review-checks.mjs', ['--cadence', 'weekly', '--run', week], { timeoutMs: commandTimeoutMs('review-checks') }),
  gate: await node('gate', 'scripts/ops/backlog-gate.mjs', ['--weekly']),
  backlogHealth: await node('backlogHealth', 'scripts/checks/check-backlog-health.mjs'),
  search: await node('search', 'scripts/reports/report-search-opportunities.mjs', ['--json'], { json: true }),
  psi: await run('psi', 'npm', ['run', '-s', 'psi-audit:check']),
  webVitals: await run('webVitals', 'npm', ['run', '-s', 'report-web-vitals']),
  noteSync: await run('noteSync', 'npm', ['run', '-s', 'note-sync-plan']),
  xQueue: await run('xQueue', 'npm', ['run', '-s', 'x-queue-surfacer']),
  coconala: await run('coconala', 'npm', ['run', '-s', 'check-coconala-orders', '--', '--json'], { json: true }),
  sales: await run('sales', 'npm', ['run', '-s', 'sales-summary']),
};

// ---- 必須の材料（欠けたら exit 1。0 と読まない）
const missing = [];
for (const r of Object.values(R)) if (['inconclusive', 'timeout'].includes(r.status)) missing.push(`${r.id}: ${r.status}（rc=${r.rc}・壁時計 ${r.durationMs}ms・実動 ${r.monoMs}ms）`);
const digestMarker = /<!-- growth-digest:(\d{4}-W\d{2}) -->/.exec(R.digest.out)?.[1];
if (digestMarker !== windowWeek) missing.push(`計測ダイジェスト ${windowWeek}（最新は ${digestMarker ?? 'なし'}。fetch-metrics の publish を確認）`);
const cells = R.business.data?.cells ?? [];
const kpi = (rows, metric, q) => rows.find((c) => c.metric === metric && c.qualification === q);
if (!cells.length) missing.push('資格別 KPI（business-review report）');
else if (kpi(cells, 'organicUsers', 'all')?.value == null) missing.push(`自然検索人数 ${windowPeriod.startDate}〜${windowPeriod.endDate}（fetch-business-metrics の取得・書き戻しを確認）`);
if (!R.triage.data) missing.push('ダイジェストの未処分一覧（growth-triage list）');
if (!R.experiments.data) missing.push('実験の期限（check-experiment-due）');

// ---- 描画
const fmt = (c) => (c == null || c.value == null ? '—' : `${Number(c.value).toLocaleString('ja-JP')}${c.coverage === 'partial' ? '（部分）' : ''}`);
const REGISTRY = loadRegistry(REPO_ROOT);
const QUALS = [...new Set(cells.filter((c) => c.qualification !== 'all').map((c) => c.qualification))];
const METRICS = [['organicUsers', '自然検索'], ['gscClicks', 'Google クリック'], ['youtubeUsers', 'YouTube 経由'], ['xUsers', 'X 経由'], ['instagramUsers', 'Instagram 経由'], ['aiAssistantUsers', 'AI アシスタント経由'], ['noteCtaClicks', 'note CTA'], ['noteSales', 'note 販売（件）'], ['noteRevenue', 'note 売上（円）'], ['coconalaOrders', 'ココナラ（件）'], ['quizStarts', '演習開始']];
const prevCells = R.businessPrev.data?.cells ?? [];
const pct = (a, b) => (a?.value == null || b?.value == null || !b.value ? '—' : `${a.value >= b.value ? '+' : ''}${(((a.value - b.value) / b.value) * 100).toFixed(1)}%`);
const failed = (r) => r.rc !== 0;
const block = (r, max = 40) => (r.out ? `\`\`\`\n${r.out.split('\n').slice(0, max).join('\n')}\n\`\`\`` : `（出力なし・rc=${r.rc}）`);
const note = (r) => (failed(r) ? `\n\n> rc=${r.rc}${r.err ? `: ${r.err.split('\n').slice(-2).join(' / ').slice(0, 200)}` : ''}` : '');

const md = [];
md.push(`<!-- weekly-review:draft ${week} -->`);
md.push(`# 週次レビュー ${week}（下書き）`, '');
md.push(`作成日: ${todayJst()}（build-weekly-review-draft・機械で決まる節だけ）`);
md.push(`対象期間: ${period.startDate} 〜 ${period.endDate}（事業レビューと計測ダイジェストは前の完了週 ${windowPeriod.startDate}〜${windowPeriod.endDate}＝${windowWeek} 窓）`, '');
md.push('> [!note] この下書きの使い方', '> `/weekly-review` はここから機械の節を写し、判断の節（計画 vs 実績・トリアージ・課題・学び・バックログの関門・申し送り）を書いて `docs/reviews/weekly/<週>-review.md` に保存する。数字は転記し直さない。', '');
if (missing.length) md.push('## 材料の欠け（先に直す）', '', ...missing.map((m) => `- ${m}`), '');

// 月の受取額（NSM）。管理画面トップと同じ組み立て（週次の CI が更新した 3 つの台帳）で、今月の途中経過と前月を出す
const RECEIPT_STATUS = { final: '確定', 'to-date': '途中', estimate: '推計', missing: '未取得' };
const thisMonth = todayJst().slice(0, 7);
md.push('## 月の受取額（手数料控除後・管理画面トップと同じ集計）', '', '| 月 | 合計 | note | ココナラ | KDP |', '|---|---|---|---|---|');
for (const m of [thisMonth, shiftMonth(thisMonth, -1)]) {
  const r = loadMonthReceipts(REPO_ROOT, m);
  const cell = (c) => `${c.value == null ? '—' : `¥${c.value.toLocaleString('ja-JP')}`}（${RECEIPT_STATUS[c.status]}${c.asOf ? `・${c.asOf.slice(5)} 取得` : ''}）`;
  md.push(`| ${m}${m === thisMonth ? '（途中）' : ''} | ${r.total == null ? '—' : `¥${r.total.toLocaleString('ja-JP')}`}${r.complete ? '（確定）' : ''} | ${r.channels.map(cell).join(' | ')} |`);
}
md.push('');

// 検索の日次監視の判定。履歴を読むだけ（取得は日次の cloudflare-metrics.yml）
try {
  const { config, ...input } = loadSearchMonitor(REPO_ROOT);
  const judged = judge(input, config);
  if (judged.broken) missing.push('検索の日次監視の判定（check-search-monitor。日別の履歴の欠け）');
  md.push(...renderSearchReviewSection(judged, { week, ga4: input.ga4, noteSales: { value: kpi(cells, 'noteSales', 'all')?.value ?? null, period: `${windowPeriod.startDate}〜${windowPeriod.endDate}` }, experiments: readDatasetIf(REPO_ROOT, 'business.experiments')?.experiments ?? [], changesOf: (page) => lastChangeOfPage(REPO_ROOT, page), labelOf: scopeLabeler(REPO_ROOT) }));
} catch (e) {
  missing.push(`検索の日次監視の判定（${String(e.message).slice(0, 120)}）`);
  md.push(`## ${SEARCH_SECTION}`, '', '- 判定できない（日別の履歴か設定を読めない）', '');
}

md.push(`## 資格別 KPI（${windowWeek} 窓・前週比）`, '');
md.push(`| 指標 | 全体 | 前週比 | ${QUALS.map((q) => qualificationShortLabel(REGISTRY, q) ?? q).join(' | ')} |`, `|---|--:|--:|${QUALS.map(() => '--:').join('|')}|`);
for (const [m, label] of METRICS) {
  if (!cells.some((c) => c.metric === m)) continue;
  md.push(`| ${label} | ${fmt(kpi(cells, m, 'all'))} | ${pct(kpi(cells, m, 'all'), kpi(prevCells, m, 'all'))} | ${QUALS.map((q) => fmt(kpi(cells, m, q))).join(' | ')} |`);
}
md.push('', '欠測（—）は 0 ではない。資格間で合算しない。', '');

md.push('## 計測ダイジェスト', '', R.digest.out || `（未取得・rc=${R.digest.rc}）`, '');

const pending = R.triage.data?.pending ?? [];
md.push(`## 計測→改善トリアージ（未処分 ${pending.length} 件）`, '');
md.push(pending.length ? pending.map((p) => `- ${p.id}［${p.category}］${p.title}（推奨: ${p.suggest.join(' / ')}）`).join('\n') : '- なし', '');
md.push('> 起票の前に、各ページの直近コミットと `.claude/todo/weekly.md` を見て対応済みでないことを確かめる。', '');

const exp = R.experiments.data;
md.push(`## 実験の期限（due ${exp?.dueCount ?? '—'} 件）`, '');
md.push(exp?.due?.length ? exp.due.map((d) => `- ${d.id} ${d.title.slice(0, 50)}: ${d.reasons.map((x) => `${x.kind} ${x.detail}`).join(' / ').slice(0, 200)}`).join('\n') : '- なし', '');

md.push('## 運営者の入力が要るもの（認証）', '', block(R.auth) + note(R.auth), '');
md.push('## 点検と Issue', '', block(R.checks, 60) + note(R.checks), '');
md.push('## バックログの関門', '', block(R.gate, 50) + note(R.gate), '');
md.push('## バックログの健全性', '', block(R.backlogHealth, 50) + note(R.backlogHealth), '');

// 直してよい候補（fileable）・週の改善件数（cycle.improvePerWeek）・週次の処置は search-opportunities と config が決める。ここでは並べるだけ
const S = R.search.data;
const perWeek = S?.config?.cycle?.improvePerWeek;
const fileable = S?.fileable ?? [];
const quota = S?.quota;
md.push(`## 検索の改善（今週 ${quota ? `${quota.recorded}/${quota.required}` : '—'} 件。直してよい ${fileable.length} 件の上位を develop で直し、npm run search-improvement -- record --page <path> --change "…" --commit で記録する）`, '');
md.push(fileable.length ? fileable.slice(0, perWeek).map((x) => `- [${x.clusterLabel}] ${x.page}「${x.queries?.[0]?.query ?? ''}」表示 ${x.impressions}・最良 ${x.bestPosition} 位${x.lastResult ? `（前回 ${x.lastResult.id}: ${x.lastResult.result}）` : ''}`).join('\n') : (S ? '- なし' : `- （未取得・rc=${R.search.rc}）`), '');
// 週次の処置（受け皿外・旧 URL・誘導の見直し・記録の無い実験・判定待ち・本番に入らない改善）。完了条件 npm run search-improvement -- triage --check --weekly
const triage = S?.triage ?? [];
const triageAction = triage.filter((t) => t.status === 'action');
md.push(`## 検索の週次処置（要処置 ${triageAction.length}・観察中 ${triage.length - triageAction.length}）`, '');
md.push(S ? (triage.length ? triage.map((t) => `- ${t.status === 'action' ? '要処置' : '観察中'} [${t.clusterLabel}] ${t.page}: ${t.action ?? t.note}`).join('\n') : '- なし') : '- （未取得）', '');
const phases = Object.groupBy(S?.experiments ?? [], (e) => e.phase);
md.push('## 検索改善の実験（直す→本番反映→計測→判定）', '', S ? `- ${Object.entries(phases).map(([k, v]) => `${k} ${v.length}`).join(' / ') || '0 件'}` : '- （未取得）', '');

const pick = (r, re, n = 8) => r.out.split('\n').filter((l) => re.test(l)).slice(0, n).join('\n');
md.push('## PSI と実ユーザー計測', '', '```', pick(R.psi, /coverage|CI ゲート違反|\*\*(TBT|CLS|LCP|SEO)/), pick(R.webVitals, /^実ユーザー|不良|要改善/), '```' + note(R.psi), '');
// build 後 SEO スキャン（check-seo-build）の件数と前週比。CI が develop の push ごとに data/analysis/ へ記録する（DN-0676）
let seoBuildHistory = null;
try { seoBuildHistory = readDatasetIf(REPO_ROOT, 'analysis.seo-build-summary')?.history ?? null; } catch { seoBuildHistory = null; }
md.push(...renderSeoBuildSection(seoBuildHistory, todayJst()));
// SNS 流入・その週の YouTube・収益カバレッジ（DN-1285）。記録を読むだけ。読めなければ節に「未取得」と理由を書く
const tryRead = (fn) => { try { return { value: fn(), error: null }; } catch (e) { return { value: null, error: e.message }; } };
const unreadable = (title, error) => [`## ${title}`, '', `- 未取得（読めない: ${error.slice(0, 200)}）`, ''];
const snsFile = datasetPath('business.weekly', { week: windowWeek });
const sns = tryRead(() => readDatasetIf(REPO_ROOT, 'business.weekly', { values: { week: windowWeek } }));
md.push(...(sns.error ? unreadable('SNS 流入', sns.error) : renderSnsInflowSection(sns.value, { windowWeek, file: snsFile })));
const yt = tryRead(() => loadContentRegistry(REPO_ROOT).publications);
md.push(...(yt.error ? unreadable('YouTube の公開', yt.error) : renderYoutubeWeekSection(yt.value, period)));
const ytResults = tryRead(() => {
  const dates = datasetFiles(REPO_ROOT, 'youtube.analytics').map((f) => /(\d{4}-\d{2}-\d{2})\.json$/.exec(f)[1]);
  const at = (date) => (date ? { date, record: readDataset(REPO_ROOT, 'youtube.analytics', { values: { date } }) } : null);
  const { current, previous } = pickYoutubeWeek(dates, period);
  const titles = new Map(youtubePublications(REPO_ROOT).map((p) => [p.id, p.title]));
  const stock = tryRead(() => {
    const { plan, publications } = loadPlanAudit(REPO_ROOT, todayJst());
    return stockCandidates({ publications, entries: plan.entries, slots: plan.slots, calendar: readDataset(REPO_ROOT, 'config.exam-calendar'), today: todayJst() });
  }).value;
  return renderYoutubeResultsSection(at(current), at(previous), {
    stock,
    latestDate: dates[0] ?? null,
    labelOf: (exam) => qualificationShortLabel(REGISTRY, exam) ?? exam,
    rank: (exam) => qualificationRank(REGISTRY, exam),
    titleOf: (id) => titles.get(id) ?? null,
  });
});
md.push(...(ytResults.error ? unreadable(YOUTUBE_SECTION, ytResults.error) : ytResults.value));
// 保管と予約（全チャネル）。作る作業は保管まで。今週出すものをここで決める
const stockAll = tryRead(() => renderStockSection(loadChannelStock(REPO_ROOT)));
md.push(...(stockAll.error ? unreadable(STOCK_SECTION, stockAll.error) : stockAll.value));
const coverageFile = datasetPath('analysis.monetization-report');
const coverage = tryRead(() => ({ report: readDatasetIf(REPO_ROOT, 'analysis.monetization-report'), trafficEnd: readLatest(REPO_ROOT, 'analysis.monetization-coverage')?.data?.meta?.trafficWindow?.end ?? null }));
md.push(...(coverage.error ? unreadable('収益カバレッジ ダッシュボード', coverage.error) : renderCoverageSection(coverage.value.report, { file: coverageFile, trafficEnd: coverage.value.trafficEnd, windowEnd: windowPeriod.endDate })));
md.push('## note 同期', '', block(R.noteSync, 10) + note(R.noteSync), '');
md.push('## X 予約キュー', '', block(R.xQueue, 15) + note(R.xQueue), '');
const co = R.coconala.data;
md.push('## ココナラ取引', '', co ? `- 要対応 ${co.actionCount}・注意 ${co.warningCount}・不整合 ${co.violationCount ?? 0}${co.inconclusive ? `・**検査不成立**（${co.reason}）` : ''}\n${[...(co.violations ?? []), ...(co.actions ?? [])].map((a) => `- ${typeof a === 'string' ? a : JSON.stringify(a).slice(0, 160)}`).join('\n')}` : `（未取得・rc=${R.coconala.rc}）`, '');
const months = R.sales.out.split('\n').filter((l) => /^【\d{4}-\d{2}】/.test(l));
md.push('## 売上台帳', '', '```', pick(R.sales, /^最終更新/, 1), ...months.slice(-2), '```', '');

const markdown = md.join('\n').replace(/\n{3,}/g, '\n\n');

console.error(`${TAG} ${week}（窓 ${windowWeek}）: 材料 ${Object.keys(R).length} 本を実行 / 失敗 ${Object.values(R).filter(failed).length}（${Object.values(R).filter(failed).map((r) => r.id).join(', ') || 'なし'}）/ 必須の欠け ${missing.length}`);
for (const m of missing) console.error(`${TAG} ✗ 欠け: ${m}`);

if (args.print) process.stdout.write(markdown + '\n');
else if (!args.check) {
  const out = datasetPath('state.weekly-review-draft');
  const abs = join(REPO_ROOT, out);
  mkdirSync(dirname(abs), { recursive: true });
  const doc = {
    schemaVersion: 1,
    week,
    period,
    window: { week: windowWeek, ...windowPeriod },
    generatedAt: new Date().toISOString(),
    missing,
    inputs: Object.values(R).map((r) => ({ id: r.id, command: r.command, rc: r.rc, status: r.status, durationMs: r.durationMs, monoMs: r.monoMs, sleptMs: r.sleptMs })),
    markdown,
  };
  writeFileSync(abs, JSON.stringify(doc, null, 2) + '\n');
  console.error(`${TAG} → ${out}（読む: node scripts/build/build-weekly-review-draft.mjs --print か、このファイルの markdown）`);
}
process.exitCode = missing.length ? 1 : 0;
