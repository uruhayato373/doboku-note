#!/usr/bin/env node
/**
 * report-ad-revenue-breakdown.mjs — GA4 の広告収益を、期間・国・端末・速報・ユニット・日・流入の別に取り直して検算する（読み取りだけ・手元の鍵で GA4 を呼ぶ）
 * 使い方:
 *   npm run report-ad-revenue-breakdown -- --end 2026-12-24 --pages <現行ページの一覧。1 列目が URL かパス>
 *   npm run report-ad-revenue-breakdown -- --end 2026-12-24 --days 7,28
 *   npm run report-ad-revenue-breakdown -- --trial rail-first --start 2026-12-28 --end 2027-01-24   # 広告の位置の案の対象ページだけを、直前の同じ長さの期間と並べる
 * 読む人: 広告の位置を変える担当。変更の前と、試験の判定のとき。週次の数字は report-ad-revenue-pages（CI の取得を読む）。
 * 罠: 個別の収益なので、結果は .tmp/ad-revenue/ だけに置く（リポジトリ・PR に写さない）。取り直すたびに別のファイルにし、前の結果を上書きしない。
 *     GA4 の収益は推定で、AdSense の確定額ではない。2026-11-23 より前は欠測（0 円ではない）。
 * exit: 0=足してよい応答だけで集計した / 1=打ち切り・しきい値などがある / 2=検査不成立（鍵が無い・取得できない・対象 0 行）
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { AD_TRIALS, usesAdPlacement } from '../../src/lib/ad-placement-trials.mjs';
import { eventsPer1000Sessions, explainChange, foldPages, joinInventory, namedRows, reportIssues, sensitivity, splitFlash, unallocated } from '../lib/ad-revenue-breakdown.mjs';
import { ADSENSE_LINKED_ON } from '../lib/ad-revenue-pages.mjs';
import { parseCliArgs } from '../lib/cli-args.mjs';
import { andFilter, ga4FromEnv, japanFilter, runReportAll } from '../lib/ga4-client.mjs';
import { loadLocalEnv } from '../lib/local-env.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';
import { SITE_ORIGIN } from '../lib/site-identity.mjs';

const TAG = '[report-ad-revenue-breakdown]';
const METRICS = ['totalAdRevenue', 'publisherAdImpressions', 'screenPageViews'];
/** 広告の位置を変えたとき、読者の操作が減っていないかを見るイベント（送信は AnalyticsProvider・演習） */
const READER_EVENTS = ['internal_nav_click', 'body_link_click', 'answer_reveal', 'note_cta_click', 'affiliate_cta_click', 'quiz_start', 'quiz_complete'];
const hostOnly = { filter: { fieldName: 'hostName', stringFilter: { matchType: 'EXACT', value: new URL(SITE_ORIGIN).hostname } } };
const shift = (date, days) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

function makeQuery({ client, property }) {
  return async ({ startDate, endDate, dimensions = [], metrics = METRICS, filters = [] }) => {
    const report = await runReportAll(client, {
      property, dateRanges: [{ startDate, endDate }], dimensions: dimensions.map((name) => ({ name })), metrics: metrics.map((name) => ({ name })),
      dimensionFilter: andFilter([hostOnly, ...filters]),
    });
    return { report, issues: reportIssues(report), rows: namedRows(report) };
  };
}
const settle = async (promise) => { try { return await promise; } catch (error) { return { report: null, issues: [`取得できない: ${String(error.message).split('\n')[0]}`], rows: null }; } };

async function readWindow(query, startDate, endDate, inventory) {
  const at = { startDate, endDate };
  const names = {
    host: { metrics: [...METRICS, 'sessions'] },
    page: { dimensions: ['pageLocation'] },
    pageJapan: { dimensions: ['pageLocation'], filters: [japanFilter()] },
    pageDevice: { dimensions: ['pageLocation', 'deviceCategory'] },
    unit: { dimensions: ['adUnitName'], metrics: ['totalAdRevenue', 'publisherAdImpressions'] },
    format: { dimensions: ['adFormat'], metrics: ['totalAdRevenue', 'publisherAdImpressions'] },
    date: { dimensions: ['date'] },
    channel: { dimensions: ['sessionDefaultChannelGroup'] },
  };
  const got = Object.fromEntries(await Promise.all(Object.entries(names).map(async ([k, q]) => [k, await settle(query({ ...at, ...q }))])));
  const fold = (key, keys) => (got[key].rows ? foldPages(got[key].rows, { origin: SITE_ORIGIN, metrics: METRICS, keys }) : null);
  const page = fold('page'), japan = fold('pageJapan'), device = fold('pageDevice', ['deviceCategory']);
  const devices = device ? Object.fromEntries([...new Set(device.pages.map((p) => p.deviceCategory))].map((d) => [d, { rows: device.pages.filter((p) => p.deviceCategory === d).length, ...splitFlash(device.pages.filter((p) => p.deviceCategory === d)) }])) : null;
  const joined = page && inventory ? joinInventory(page.pages, inventory) : null;
  // 同じ長さの前の期間。計測の開始日より前にかかるときは比べない
  const days = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;
  const previousStart = shift(startDate, -days);
  const previous = previousStart >= ADSENSE_LINKED_ON ? await settle(query({ startDate: previousStart, endDate: shift(startDate, -1), metrics: METRICS })) : null;
  return {
    startDate, endDate, changeFromPrevious: explainChange(previous?.rows?.[0], got.host.rows?.[0]),
    issues: Object.fromEntries(Object.entries(got).filter(([, v]) => v.issues.length).map(([k, v]) => [k, v.issues])),
    rowCounts: Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.report?.rowCount ?? null])),
    host: got.host.rows?.[0] ?? null,
    pages: page && splitFlash(page.pages), foreignRows: page?.excluded ?? null,
    unallocatedYen: page ? unallocated(got.host.rows?.[0], page.pages) : null,
    japan: japan && splitFlash(japan.pages), devices,
    inventory: joined && { current: inventory.length, matched: joined.matched.length, noRow: joined.noRow.length, outside: { rows: joined.outside.length, ...Object.fromEntries(METRICS.map((m) => [m, joined.outside.reduce((n, p) => n + p[m], 0)])) } },
    units: got.unit.rows, formats: got.format.rows, dates: got.date.rows, channels: got.channel.rows,
  };
}

/** サイトの記事と資格トップを、広告の位置の案が読む形（分類・字数）で並べる。対象はサイトの描画と同じ関数で決める */
async function trialPages() {
  const load = (path) => import(join(REPO_ROOT, 'src', 'lib', path));
  const [docs, plan, classifier, routes, categories] = await Promise.all(['docs.ts', 'article-cta-plan.ts', 'doc-classifier.ts', 'content-routes.ts', 'categories.ts'].map(load));
  const out = [];
  for (const meta of docs.getAllDocsMeta().filter((d) => d.published !== false)) {
    const doc = await docs.getDoc(meta.slug);
    if (!doc) continue;
    const { docGroup, headings, body } = plan.planArticleCtas(doc, []);
    out.push({ path: routes.getPublicDocPath(meta.slug), slug: meta.slug, category: meta.category, docGroup, career: classifier.isCareerDoc(meta), h2Count: headings.filter((h) => h.level === 2).length, bodyLength: body.length });
  }
  for (const { slug } of categories.getAllCategories()) out.push({ path: categories.getCategoryHubPath(slug), slug: `category:${slug}` });
  return out;
}

async function readTrial(query, key, startDate, endDate) {
  const paths = new Set((await trialPages()).filter((p) => usesAdPlacement(key, p, { preview: null })).map((p) => p.path));
  const days = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;
  const read = async (from, to) => {
    // 対象ページで実際に記録された URL（クエリ違いを含む）を先に集め、その URL だけに絞って合計を取る＝訪問が重複しない
    const listed = await settle(query({ startDate: from, endDate: to, dimensions: ['pageLocation'] }));
    const values = listed.rows ? foldPages(listed.rows, { origin: SITE_ORIGIN, metrics: METRICS }).pages.filter((p) => paths.has(p.page)).flatMap((p) => p.locations) : [];
    if (!values.length) return { startDate: from, endDate: to, total: null, events: null, issues: [...listed.issues, '対象ページの記録が無い'] };
    const only = { filter: { fieldName: 'pageLocation', inListFilter: { values } } };
    const [total, events] = await Promise.all([
      settle(query({ startDate: from, endDate: to, metrics: [...METRICS, 'sessions'], filters: [only] })),
      settle(query({ startDate: from, endDate: to, dimensions: ['eventName'], metrics: ['eventCount'], filters: [only, { filter: { fieldName: 'eventName', inListFilter: { values: READER_EVENTS } } }] })),
    ]);
    return { startDate: from, endDate: to, total: total.rows?.[0] ?? null, events: eventsPer1000Sessions(events.rows, total.rows?.[0]?.sessions), issues: [...listed.issues, ...total.issues, ...events.issues] };
  };
  const beforeStart = shift(startDate, -days);
  const [before, after] = await Promise.all([beforeStart >= ADSENSE_LINKED_ON ? read(beforeStart, shift(startDate, -1)) : null, read(startDate, endDate)]);
  return { trial: key, pages: paths.size, before, after, change: explainChange(before?.total, after.total) };
}

const args = parseCliArgs({ start: { type: 'string' }, end: { type: 'string' }, days: { type: 'string', default: '7,28' }, pages: { type: 'string' }, trial: { type: 'string' } });
const stop = (message) => { console.error(`${TAG} ${message}`); process.exit(2); };
if (!/^\d{4}-\d{2}-\d{2}$/.test(args.end ?? '')) stop('--end YYYY-MM-DD が要る（GA4 は当日・前日の値が動く。2 日以上前を指定する）');
if (args.trial && !AD_TRIALS[args.trial]) stop(`知らない比較: ${args.trial}（${Object.keys(AD_TRIALS).join(' / ')}）`);
if (args.trial && !((args.start ?? '') >= ADSENSE_LINKED_ON)) stop(`--start は ${ADSENSE_LINKED_ON} 以降（それより前は収益が欠測）`);
loadLocalEnv();
let ga4;
try { ga4 = ga4FromEnv(); } catch (error) { stop(error.message); }
const query = makeQuery(ga4);
const inventory = args.pages ? readFileSync(args.pages, 'utf8').replace(/^\uFEFF/, '').split('\n').filter((line) => line.trim()).map((line) => line.split(',')[0].trim().replace(/^"|"$/g, '').replace(SITE_ORIGIN, '')).filter((p) => p.startsWith('/') || p === '').map((p) => p || '/') : null;
const fetchedAt = new Date().toISOString();
const result = args.trial
  ? { fetchedAt, trial: await readTrial(query, args.trial, args.start, args.end) }
  : { fetchedAt, currency: 'JPY', timeZone: 'GA4 プロパティの設定（日本時間）', windows: await Promise.all(args.days.split(',').map((d) => readWindow(query, shift(args.end, 1 - Number(d)), args.end, inventory))) };
const dir = join(REPO_ROOT, '.tmp', 'ad-revenue');
mkdirSync(dir, { recursive: true });
const file = join(dir, `${args.trial ?? 'breakdown'}-${args.end}-${fetchedAt.replace(/[:.]/g, '')}.json`);
writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`, { flag: 'wx' });

const yen = (v) => (v == null ? '—' : v.toFixed(2));
if (args.trial) {
  const { trial, pages, before, after, change } = result.trial;
  console.log(`${TAG} ${trial} 対象 ${pages} ページ（ほかの変更と季節の差を含む。位置だけの効果ではない）`);
  for (const [label, w] of [['前', before], ['後', after]]) {
    if (!w) { console.log(`  ${label}: 計測の開始日 ${ADSENSE_LINKED_ON} より前にかかるので比べない`); continue; }
    console.log(`  ${label} ${w.startDate}〜${w.endDate}: ${yen(w.total?.totalAdRevenue)} 円・${w.total?.screenPageViews ?? '—'} PV・${w.total?.sessions ?? '—'} 訪問 / 操作（1,000 訪問あたり） ${w.events ? Object.entries(w.events).map(([k, v]) => `${k} ${v.per1000.toFixed(1)}`).join('・') || '記録なし' : '取れない'}${w.issues.length ? ` / 問題 ${w.issues.join('・')}` : ''}`);
  }
  if (change) console.log(`  差 ${yen(change.total)} 円 = 閲覧数の変化 ${yen(change.byViews)} ＋ 千 PV あたり収益の変化 ${yen(change.byRpm)}`);
  process.exitCode = !pages || !after.total ? 2 : before?.issues.length || after.issues.length ? 1 : 0;
} else {
  for (const w of result.windows) {
    if (w.startDate < ADSENSE_LINKED_ON) console.warn(`${TAG} ${w.startDate} は計測の開始日 ${ADSENSE_LINKED_ON} より前（欠測を含む）`);
    console.log(`${TAG} ${w.startDate}〜${w.endDate} / 行 ${JSON.stringify(w.rowCounts)}`);
    console.log(`  ホスト計 ${yen(w.host?.totalAdRevenue)} 円・${w.host?.screenPageViews ?? '—'} PV・${w.host?.sessions ?? '—'} 訪問 / ページ計 ${yen(w.pages?.all.totalAdRevenue)} 円 / 配れない差 ${yen(w.unallocatedYen)} 円 / 別ホストの行 ${w.foreignRows?.rows ?? '—'}`);
    for (const [label, part] of [['全地域', w.pages], ['国内', w.japan], ...Object.entries(w.devices ?? {})]) {
      if (part) console.log(`  ${label}: 速報 ${yen(part.flash.totalAdRevenue)} 円（${part.flash.screenPageViews} PV） / 速報以外 ${yen(part.evergreen.totalAdRevenue)} 円（${part.evergreen.screenPageViews} PV・千PV ${yen(part.evergreen.rpm)} 円）`);
    }
    const c = w.changeFromPrevious;
    console.log(c ? `  前の同じ長さの期間との差 ${yen(c.total)} 円 = 閲覧数の変化 ${yen(c.byViews)} ＋ 千 PV あたり収益の変化 ${yen(c.byRpm)}` : '  前の同じ長さの期間との差: 比べない（計測の開始日より前にかかる・取れない）');
    if (w.inventory) console.log(`  現行 ${w.inventory.current} ページ: 一致 ${w.inventory.matched}・行なし ${w.inventory.noRow}（0 円とは限らない）・対象外 ${w.inventory.outside.rows} 件 ${yen(w.inventory.outside.totalAdRevenue)} 円`);
    for (const u of w.units ?? []) console.log(`  ユニット ${u.adUnitName}: ${yen(u.totalAdRevenue)} 円・表示 ${u.publisherAdImpressions}`);
    const rail = w.units?.find((u) => /rail/.test(u.adUnitName));
    if (w.pages && w.japan && rail) console.log(`  感度（1 つだけ動かした場合・予測ではない）: ${JSON.stringify(sensitivity({ evergreenRevenueYen: w.pages.evergreen.totalAdRevenue, evergreenJapanRpm: w.japan.evergreen.rpm, railRevenueYen: rail.totalAdRevenue }))}`);
    for (const [k, v] of Object.entries(w.issues)) console.log(`  注意 ${k}: ${v.join('・')}`);
  }
  const missing = result.windows.some((w) => !w.host || !w.pages?.all.rows);
  process.exitCode = missing ? 2 : result.windows.some((w) => Object.keys(w.issues).length) ? 1 : 0;
}
console.log(`${TAG} 記録: ${relative(REPO_ROOT, file)}（手元だけ。リポジトリに写さない）`);
