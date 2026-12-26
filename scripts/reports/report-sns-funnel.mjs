#!/usr/bin/env node
/**
 * 既定は最新の GA4 レポート（campaign・campaign-note-cta）だけを読む。書き込みはしない。exit 2 = 取得が無い・打ち切り。
 *   npm run report-sns-funnel                        # 保存済みの 28 日（訪問と教材クリック）
 *   npm run report-sns-funnel -- --stages            # 手元の鍵で GA4 を読み、7 日と 28 日の段（節→演習→自己点検→教材）を資格×型で出す。直近の完了月の広告収益・販売・受取の別表も付ける
 *   npm run report-sns-funnel -- --stages --end 2026-12-24
 * 両方とも、SNS の集計と同じ期間の外部販売・広告収益・受取額の別表（lib/period-money.mjs）を付ける。
 * 罠: 金額は画面にだけ出す（公開リポジトリの文書へ写さない）。販売先へ直接行ったクリックと購入は入らない。
 */
// npm run report-sns-funnel — SNS の utm_campaign 別のサイトセッション（分母）と教材クリックを表示（共有リンクは別行）
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listReports } from '../lib/metric-reports.mjs';
import { namedRows, reportIssues } from '../lib/ad-revenue-breakdown.mjs';
import { ADSENSE_LINKED_ON } from '../lib/ad-revenue-pages.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { ga4FromEnv, runReportAll } from '../lib/ga4-client.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { loadLocalEnv } from '../lib/local-env.mjs';
import { loadMonthReceipts } from '../lib/net-receipts-ledger.mjs';
import { campaignNames } from '../lib/metric-status.mjs';
import { FUNNEL_EVENTS, FUNNEL_STAGES, buildSnsFunnel, buildSnsStages, groupByQualificationType, usersCell } from '../lib/sns-funnel.mjs';
import { readDatasetIf } from '../lib/dataset-io.mjs';
import { periodMoney } from '../lib/period-money.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const shift = (date, days) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** X の月次計画の exam の略号 → 資格 id（civil-1+2 のような複数資格は略号のまま） */
const X_EXAM_IDS = { 'civil-1': 'civil-construction-1', 'civil-2': 'civil-construction-2', 'concrete-chief': 'concrete-chief-engineer', 'pe-comprehensive': 'pe-comprehensive-management' };

/** utm_campaign → 資格・型・予定の初回の日。X は月次計画、動画はパックの置き場、Instagram の入口は 1級土木 */
function campaignMeta() {
  const meta = new Map();
  const dir = join(ROOT, 'content/sns/x/campaigns');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    for (const post of JSON.parse(readFileSync(join(dir, file), 'utf8')).posts ?? []) {
      const name = post.target && new URL(post.target).searchParams.get('utm_campaign');
      if (!name) continue;
      const known = meta.get(name);
      meta.set(name, { qualification: X_EXAM_IDS[post.exam] ?? post.exam ?? '不明', type: `X ${post.type ?? '不明'}`, firstDate: known?.firstDate && known.firstDate < post.date ? known.firstDate : post.date ?? null });
    }
  }
  const packs = join(ROOT, 'content/sns/video-packs');
  if (existsSync(packs)) for (const q of readdirSync(packs, { withFileTypes: true }).filter((d) => d.isDirectory())) for (const pack of readdirSync(join(packs, q.name))) meta.set(pack, { qualification: q.name, type: '動画', firstDate: null });
  // プロフィール・ハイライトの共有リンクは資格も型も決められない
  for (const name of ['bio-link', 'ig-highlight', 'x-profile']) meta.set(name, { qualification: '共有', type: '共有リンク', firstDate: null });
  for (let week = 1; week <= 6; week += 1) meta.set(`ig-entry-w0${week}`, { qualification: 'civil-construction-1', type: 'Instagram 入口', firstDate: null });
  return meta;
}

/** 同じ期間の外部販売・広告収益・受取額。別の測り方なので足し合わせない。金額は画面にだけ出す */
function printMoney(period, adRevenue) {
  console.log(`別表 ${period.startDate}〜${period.endDate}: 項目 / 金額 / 範囲`);
  const rows = periodMoney({ period, adRevenue, noteSales: readDatasetIf(ROOT, 'note.sales'), coconalaRevenue: readDatasetIf(ROOT, 'coconala.revenue'), kdpRoyalties: readDatasetIf(ROOT, 'kdp.royalties') });
  for (const r of rows) console.log(`  ${r.item} / ${r.value === null ? '—' : `${Math.round(r.value).toLocaleString('ja-JP')} 円`} / ${r.note}`);
}

async function stages() {
  const args = parseCliArgs({ stages: { type: 'boolean' }, end: { type: 'string' } });
  const end = args.end ?? shift(todayJst(), -2);
  loadLocalEnv();
  const { client, property } = ga4FromEnv();
  const query = async (startDate, endDate, dimensions, metrics, dimensionFilter) => {
    const report = await runReportAll(client, { property, dateRanges: [{ startDate, endDate }], dimensions: dimensions.map((name) => ({ name })), metrics: metrics.map((name) => ({ name })), ...(dimensionFilter ? { dimensionFilter } : {}) });
    return { issues: reportIssues(report), rows: namedRows(report) };
  };
  const meta = campaignMeta();
  let problems = 0;
  let inspected = 0;
  for (const days of [7, 28]) {
    const start = shift(end, 1 - days);
    const [visits, events] = await Promise.all([
      query(start, end, ['sessionCampaignName'], ['sessions', 'activeUsers']),
      query(start, end, ['sessionCampaignName', 'eventName'], ['eventCount'], { filter: { fieldName: 'eventName', inListFilter: { values: FUNNEL_EVENTS } } }),
    ]);
    const { rows } = buildSnsFunnel({ campaigns: visits.rows.map((r) => ({ campaign: r.sessionCampaignName, sessions: r.sessions, activeUsers: r.activeUsers })), clicks: [], xNames: campaignNames(ROOT, 'x-campaigns'), videoNames: campaignNames(ROOT, 'video-packs') });
    const issues = [...visits.issues, ...events.issues];
    const list = buildSnsStages({ rows, events: events.issues.length ? null : events.rows, meta, endDate: end });
    inspected += list.length;
    problems += issues.length;
    console.log(`\nGA4 ${start}〜${end}（${days} 日）: 流入のあったキャンペーン ${list.length} 件${issues.length ? ` / 注意 ${issues.join('・')}` : ''}`);
    console.log(`資格 / 型 / 本数 / 利用者（重複なし） / 訪問（分母） / ${FUNNEL_STAGES.map(([l]) => l).join(' / ')}（カッコ内は訪問 100 あたり）`);
    for (const g of groupByQualificationType(list)) {
      // 利用者はキャンペーンをまたいで重複するので、組ごとに GA4 へまとめて聞く
      const users = await query(start, end, [], ['activeUsers'], { filter: { fieldName: 'sessionCampaignName', inListFilter: { values: g.names } } });
      problems += users.issues.length;
      console.log(`${g.qualification} / ${g.type} / ${g.campaigns} / ${usersCell(g, users.issues.length ? null : users.rows[0]?.activeUsers ?? null)} / ${g.sessions} / ${FUNNEL_STAGES.map(([l]) => (g.stages[l] === null ? '—' : `${g.stages[l]}（${g.sessions ? (g.stages[l] / g.sessions * 100).toFixed(1) : '—'}）`)).join(' / ')}`);
    }
    for (const r of list.slice(0, 10)) console.log(`  ${r.group} ${r.campaign}: 利用者 ${r.users ?? '未取得'}・訪問 ${r.sessions}${r.dateMismatch ? '・配信日ずれ（予定日より前の流入）' : ''}`);
    const ad = start >= ADSENSE_LINKED_ON ? await query(start, end, [], ['totalAdRevenue']) : null;
    printMoney({ startDate: start, endDate: end }, ad && !ad.issues.length ? ad.rows[0]?.totalAdRevenue ?? null : null);
  }
  console.log('\n記事の節を読んだこと自体のイベントは無い（次の節・ページへ進んだクリックで代える）。販売先へ直接の移動と購入はここに無い。');

  // 別表: 直近の完了した 2 か月。3 つは別の測り方なので足し合わせない・個人の購入へ結び付けない
  console.log('\n月 / 広告収益（GA4 の推定） / note の販売額 / 受取額（全チャネル・手数料控除後）');
  const [year, month] = todayJst().split('-').map(Number);
  for (const back of [2, 1]) {
    const first = new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 10);
    const last = shift(new Date(Date.UTC(year, month - back, 1)).toISOString().slice(0, 10), -1);
    const ad = first >= ADSENSE_LINKED_ON ? await query(first, last, [], ['totalAdRevenue']) : null;
    const receipts = loadMonthReceipts(ROOT, first.slice(0, 7));
    const yen = (v) => (v == null ? '未取得' : `${Math.round(v).toLocaleString('ja-JP')} 円`);
    console.log(`${first.slice(0, 7)} / ${ad ? yen(ad.issues.length ? null : ad.rows[0]?.totalAdRevenue) : '欠測（計測の開始前を含む）'} / ${yen(receipts.channels.find((c) => c.id === 'note')?.gross)} / ${yen(receipts.total)}${receipts.complete ? '' : '（未確定・欠けあり）'}`);
  }
  process.exitCode = !inspected ? 2 : problems ? 1 : 0;
}

if (process.argv.includes('--stages')) {
  await stages();
  process.exit();
}

const campaign = listReports(ROOT, 'ga4.campaign')[0];
const cta = listReports(ROOT, 'ga4.campaign-note-cta')[0];
const same = (a, b) => a.data.meta.startDate === b.data.meta.startDate && a.data.meta.endDate === b.data.meta.endDate;
if (!campaign || !cta || !same(campaign, cta) || campaign.data.meta.truncated || cta.data.meta.truncated) {
  console.error('[report-sns-funnel] 同じ期間の campaign と campaign-note-cta が揃っていないか、打ち切られている（検査不成立）');
  process.exit(2);
}
const { rows, definedWithoutRows } = buildSnsFunnel({ campaigns: campaign.data.rows, clicks: cta.data.rows, xNames: campaignNames(ROOT, 'x-campaigns'), videoNames: campaignNames(ROOT, 'video-packs') });
console.log(`GA4 ${campaign.data.meta.startDate}〜${campaign.data.meta.endDate}（${campaign.ref}）`);
console.log('媒体 / utm_campaign / 利用者 / サイトのセッション / 教材クリック');
for (const r of rows) console.log(`${r.group} / ${r.campaign} / ${r.users ?? '未取得'} / ${r.sessions} / ${r.noteClicks}`);
console.log('\n資格 / 型 / 本数 / 利用者 / 訪問（「延べ」はキャンペーンをまたぐ重複を含む。重複なしは --stages）');
const grouped = groupByQualificationType(buildSnsStages({ rows, events: null, meta: campaignMeta(), endDate: campaign.data.meta.endDate }));
for (const g of grouped) console.log(`${g.qualification} / ${g.type} / ${g.campaigns} / ${usersCell(g)} / ${g.sessions}`);
console.log('7 日の保存データは無い（7 日の利用者は --stages で GA4 から読む）。広告収益も --stages で読む\n');
for (const days of [7, 28]) printMoney({ startDate: shift(campaign.data.meta.endDate, 1 - days), endDate: campaign.data.meta.endDate }, null);
console.log(`一致 ${rows.length} 件。X・動画の定義済みで行が無いキャンペーン ${definedWithoutRows} 件（未公開・期間外・計測なしを区別できないので 0 にしない）`);
console.log('節の移動・演習・自己点検の段は --stages で GA4 から読む。販売先へ直接の移動・購入は無い');
