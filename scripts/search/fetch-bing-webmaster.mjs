#!/usr/bin/env node
/**
 * fetch-bing-webmaster.mjs — Bing Webmaster Tools API から検索クエリ・ページ・日次トラフィックと、クロール・索引の数、クロールの問題、登録済みの sitemap を取得する。
 * sitemap（/sitemap.xml）が Bing に未登録のときだけ SubmitFeed で送る。
 *
 * なぜ: GA4 の Organic Search は bing が google の数十倍（2026-09 の 14 日で 2,683 対 82 users）で、
 * bot 混入の疑いを GA4 だけでは確かめられない。Bing 側の実クリック・表示と照合し、成長ダイジェストでは
 * google（GSC 突合）と bing を分けて扱う。
 *
 * 認証: 環境変数 BING_WEBMASTER_API_KEY（Bing Webmaster Tools → 設定 → API アクセス で発行し GitHub Secret へ）。
 * サイト: BING_SITE_URL（既定 https://doboku-note.com/。Bing に登録した URL と完全一致が必要）。
 *
 * Usage:
 *   node scripts/search/fetch-bing-webmaster.mjs            # 取得して書く
 *   node scripts/search/fetch-bing-webmaster.mjs --dry-run  # 取得だけ
 *
 * 出力: data/bing/snapshots/YYYY-MM-DD.json（直近 12 週のバケットだけを残す）
 * exit: 0 全取得 / 1 取得失敗あり（取れた分は書く）/ 2 検査不成立（キー未設定＝ファイルは書かない・0 と記録しない）
 *
 * npm run fetch-bing-webmaster — Bing Webmaster API（query/page/日次traffic・直近12週）→ metrics/bing/。要 BING_WEBMASTER_API_KEY（無ければ exit 2・0と記録しない）
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadLocalEnv } from '../lib/local-env.mjs';
import { normalizeBing, normalizeBingCrawl, normalizeBingIssues, normalizeBingFeeds, hasFeed, redactKey } from '../lib/bing-webmaster.mjs';
import { addDays, jst } from '../lib/business-direction.mjs';
import { datasetPath } from '../lib/datasets.mjs';
import { SITE_ORIGIN } from '../lib/site-identity.mjs';

loadLocalEnv();

const TAG = '[bing-webmaster]';
const API = 'https://ssl.bing.com/webmaster/api.svc/json';
const ENDPOINTS = { query: 'GetQueryStats', page: 'GetPageStats', traffic: 'GetRankAndTrafficStats', crawl: 'GetCrawlStats' };
const SITEMAP_URL = `${SITE_ORIGIN}/sitemap.xml`;

async function call(method, siteUrl, key, body = null) {
  const qs = body ? `apikey=${encodeURIComponent(key)}` : `siteUrl=${encodeURIComponent(siteUrl)}&apikey=${encodeURIComponent(key)}`;
  const res = await fetch(`${API}/${method}?${qs}`, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' }, body: JSON.stringify(body) }
    : { headers: { Accept: 'application/json' } });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  return JSON.parse(text);
}
const fail = (e) => ({ ok: false, error: redactKey(e?.message ?? e).slice(0, 300) });

async function main() {
  const key = process.env.BING_WEBMASTER_API_KEY;
  const siteUrl = process.env.BING_SITE_URL || `${SITE_ORIGIN}/`;
  if (!key) {
    console.error(`${TAG} 検査不成立: BING_WEBMASTER_API_KEY が未設定（Bing Webmaster Tools → 設定 → API アクセスで発行し GitHub Secret へ登録）`);
    return 2;
  }
  const today = jst();
  const since = addDays(today, -84);
  const out = { schemaVersion: 1, siteUrl, fetchedAt: new Date().toISOString(), since, sections: {} };
  for (const [kind, method] of Object.entries(ENDPOINTS)) {
    try {
      const body = await call(method, siteUrl, key);
      out.sections[kind] = { ok: true, rows: kind === 'crawl' ? normalizeBingCrawl(body, { since }) : normalizeBing(kind, body, { since }) };
    } catch (e) {
      out.sections[kind] = fail(e);
    }
  }
  // クロールで問題のあった URL と、登録済みの sitemap。sitemap が未登録のときだけ送る（毎週送り直さない）
  try {
    out.crawlIssues = { ok: true, rows: normalizeBingIssues(await call('GetCrawlIssues', siteUrl, key)) };
  } catch (e) {
    out.crawlIssues = fail(e);
  }
  try {
    const rows = normalizeBingFeeds(await call('GetFeeds', siteUrl, key));
    const listed = hasFeed(rows, SITEMAP_URL);
    let submitted = false;
    if (!listed && !process.argv.includes('--dry-run')) {
      await call('SubmitFeed', siteUrl, key, { siteUrl, feedUrl: SITEMAP_URL });
      submitted = true;
    }
    out.feeds = { ok: true, rows, sitemap: { url: SITEMAP_URL, listed, submitted } };
  } catch (e) {
    out.feeds = fail(e);
  }
  for (const [name, s] of [['crawlIssues', out.crawlIssues], ['feeds', out.feeds]]) console.log(`${TAG} ${name}: ${s.ok ? `${s.rows.length} 件${s.sitemap ? `（sitemap ${s.sitemap.listed ? '登録済み' : s.sitemap.submitted ? '未登録だったので送信' : '未登録・dry-run のため未送信'}）` : ''}` : `失敗 ${s.error}`}`);
  const extraFailed = [out.crawlIssues, out.feeds].filter((s) => !s.ok).length;
  const entries = Object.entries(out.sections);
  const failed = entries.filter(([, s]) => !s.ok);
  for (const [kind, s] of entries) console.log(`${TAG} ${kind}: ${s.ok ? `${s.rows.length} 行` : `失敗 ${s.error}`}`);
  console.log(`${TAG} ${siteUrl} 区画 ${entries.length} 件中 取得 ${entries.length - failed.length} / 失敗 ${failed.length}（${since} 以降のバケット）`);
  if (failed.length === entries.length) return 1;
  if (!process.argv.includes('--dry-run')) {
    const file = datasetPath('bing.snapshots', { date: today });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(out)}\n`);
    console.log(`${TAG} → ${file}`);
  }
  return failed.length || extraFailed ? 1 : 0;
}

main().then(
  (code) => { process.exitCode = code; },
  (e) => { console.error(`${TAG} 失敗: ${redactKey(e?.stack ?? e)}`); process.exitCode = 1; },
);
