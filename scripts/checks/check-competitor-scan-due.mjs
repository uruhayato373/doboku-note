#!/usr/bin/env node
/**
 * check-competitor-scan-due.mjs
 * ---------------------------------------------------------------------------
 * 競合の再取得（scout-*-competitors）が四半期サイクル（既定90日）に対して期限切れかを
 * 全チャネル（note / coconala / x / ig / youtube）と、資格キーワードでの市場スキャン（market）と、悩み別の外の調査（demand・
 * config/demand-map.json の research）で機械判定する surfacer。
 * note / coconala は土曜の Mac の収集（weekly-collect の competitors 段・四半期の最初の土曜）が自動取得し、本 surfacer は
 * その失敗・停止の backstop（DN-0852。旧 competitor-scan.yml）。X はログイン済み個人セッションが
 * 必要なため、weekly-review-guard / weekly-review から手動期限を通知する。YouTube は四半期の初日の youtube-competitors.yml（DN-0596）。
 *
 * 判定: 各チャネルの時系列（台帳 <取得元>.competitors・market は analysis.qualification-market）の最新の日付から経過日数
 *       >= しきい値（既定90日）で DUE。履歴が無ければ DUE(初回)。
 *
 * 使い方:
 *   npm run check-competitor-scan-due                 # 全チャネルの1行サマリ
 *   npm run check-competitor-scan-due -- --json       # weekly-review エージェント用 JSON
 *   npm run check-competitor-scan-due -- --platform x # 単一チャネルのみ
 *   npm run check-competitor-scan-due -- --days 120   # しきい値変更
 * 常に exit 0（非ブロッキング surfacer）。
 * ---------------------------------------------------------------------------
 */

import { positionsReviewDue } from '../lib/competitor-positions.mjs';
import { freshnessDays, latestFileDate } from '../lib/datasets.mjs';
import { readDatasetIf } from '../lib/dataset-io.mjs';
import { researchDue } from '../lib/demand-map.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';


// チャネル → 時系列の台帳の id
const PLATFORMS = {
  note: { dataset: 'note.competitors', automation: 'weekly-collect', review: '土曜の収集の competitors 段を確認（取り直しは node scripts/ops/weekly-collect.mjs --only competitors）。取得済みなら /competitor-review --platform note で意味分析' },
  coconala: { dataset: 'coconala.competitors', automation: 'weekly-collect', review: '土曜の収集の competitors 段を確認（取り直しは node scripts/ops/weekly-collect.mjs --only competitors）。取得済みなら /competitor-review --platform coconala で意味分析' },
  x: { dataset: 'x.competitors', review: '/competitor-review --platform x' },
  // SNS 保留中（2026-10-17〜）は Instagram の取得を回していないので期限で鳴らさない。再開時に取得の置き場を決めて paused を外す（DN-0817）
  ig: { dataset: 'instagram.competitors', paused: 'SNS 保留中（2026-10-17〜）', review: 'npm run scout-ig-competitors → /competitor-review --platform ig で意味分析' },
  // YouTube は一覧（yt-dlp）を四半期の初日に GitHub Actions（youtube-competitors.yml）が取る。分析の文章は docs/marketing/06c（画面・尺・型）
  youtube: { dataset: 'youtube.competitors', automation: 'ci', review: 'youtube-competitors.yml の最新の run と automation-failure Issue（channel: youtube-competitors）を確認（手で取り直すなら npm run scout-youtube-competitors）。取得済みなら docs/marketing/06c の再取得手順で前回と比べる' },
  // 講座の企業は取得スクリプトが無く、公式ページの目視で入れる。期限は台帳の freshness.warnDays
  courses: { dataset: 'courses.competitors', review: '/competitor-review の講座の企業の手順で公式ページを見て観測を足す' },
  // 資格ごとの混み具合（YouTube・note・ココナラの検索）。展開の判断（npm run qualification-market）が読む
  market: { dataset: 'analysis.qualification-market', review: 'npm run scan-qualification-market -- --coconala → /competitor-review で展開の判断を見直す' },
  // 悩み別の外の調査（ディープリサーチ・競合の論点地図・需要の証拠）。前回の日と間隔は config/demand-map.json の research が持つ（1 回 1 資格）
  demand: { dataset: 'config.demand-map', research: true, review: 'docs/strategy/13「悩みの軸」の運用の手順で次の資格を調べ、demand-map.json の research.runs に追記する（次の資格は npm run report-demand-map）' },
};

const args = process.argv.slice(2);
const WANT_JSON = args.includes('--json');
const di = args.indexOf('--days');
// しきい値はチャネルごとに台帳（scripts/lib/datasets.mjs）の freshness.warnDays。--days は全チャネルに掛ける一時的な上書き
const DAYS_OVERRIDE = di >= 0 && args[di + 1] ? parseInt(args[di + 1], 10) || null : null;
const demandResearch = () => {
  const map = readDatasetIf(ROOT, 'config.demand-map');
  return map?.research ? researchDue(map, todayJst()) : null;
};
const thresholdOf = (dataset) => DAYS_OVERRIDE ?? (dataset === 'config.demand-map' ? demandResearch()?.intervalDays ?? 90 : freshnessDays(dataset, 'warnDays'));
const pi = args.indexOf('--platform');
const ONLY = pi >= 0 && args[pi + 1] ? args[pi + 1] : null;

const latestScanDate = (dataset) => (dataset === 'config.demand-map' ? demandResearch()?.last?.date ?? null : latestFileDate(ROOT, dataset));

const platforms = ONLY ? { [ONLY]: PLATFORMS[ONLY] } : PLATFORMS;
if (ONLY && !PLATFORMS[ONLY]) {
  console.error(`ERROR: 未知のチャネル "${ONLY}"（${Object.keys(PLATFORMS).join('|')}）`);
  process.exit(0);
}

const perPlatform = {};
for (const [name, cfg] of Object.entries(platforms)) {
  const last = latestScanDate(cfg.dataset);
  const daysSince = last ? Math.floor((Date.now() - Date.parse(last + 'T00:00:00Z')) / 86400000) : null;
  const due = !cfg.paused && (last == null || daysSince >= thresholdOf(cfg.dataset));
  perPlatform[name] = { lastScan: last, daysSince, due, paused: cfg.paused ?? null, automation: cfg.automation ?? 'manual', review: cfg.review };
}

// 取得物が分析より新しければ、資格ごとの立ち位置を読み直す。期限ではなく取得の更新で鳴らす
if (!ONLY) {
  const position = positionsReviewDue(ROOT);
  perPlatform.positions = {
    lastScan: position.reviewedOn,
    daysSince: position.reviewedOn ? Math.floor((Date.now() - Date.parse(position.reviewedOn + 'T00:00:00Z')) / 86400000) : null,
    due: position.due,
    paused: null,
    automation: 'manual',
    review: `/competitor-review の手順 2・3 で立ち位置を読み直す（取得の最新 ${position.newest ?? 'なし'}）`,
  };
}

const dueList = Object.entries(perPlatform).filter(([, v]) => v.due).map(([k]) => k);
const result = {
  check: 'competitor-scan-due',
  // 全チャネルが同じ値のあいだは「その値」。分かれたら最大（チャネルごとの値は台帳と下の本文に出る）
  thresholdDays: Math.max(...Object.values(platforms).map((cfg) => thresholdOf(cfg.dataset))),
  anyDue: dueList.length > 0,
  duePlatforms: dueList,
  platforms: perPlatform,
};

if (WANT_JSON) {
  console.log(JSON.stringify(result, null, 2));
} else {
  for (const [name, v] of Object.entries(perPlatform)) {
    if (v.paused) {
      console.log(`[競合再スキャン:${name}] 保留: ${v.paused}（前回 ${v.lastScan ?? 'なし'}）`);
    } else if (v.due) {
      if (name === 'positions') {
        console.log(`[競合再スキャン:positions] DUE: 分析 ${v.lastScan ?? 'なし'} → ${v.review}`);
        continue;
      }
      console.log(
        v.lastScan
          ? `[競合再スキャン:${name}] DUE: 前回 ${v.lastScan}（${v.daysSince}日前・しきい値${thresholdOf(platforms[name].dataset)}日）→ ${v.review}`
          : `[競合再スキャン:${name}] DUE: 履歴なし（初回）→ ${v.review}`
      );
    } else {
      if (name === 'positions') {
        console.log(`[競合再スキャン:positions] OK: 分析 ${v.lastScan}（取得より新しい）`);
        continue;
      }
      console.log(`[競合再スキャン:${name}] OK: 前回 ${v.lastScan}（${v.daysSince}日前・次回まで${thresholdOf(platforms[name].dataset) - v.daysSince}日）`);
    }
  }
}
// --fail-on-due: 期限切れなら exit 1（quality-audit の ops:true・cadence weekly＝土曜の週次レビューが読む・DN-0847。それまでは日次・DN-0394）。既定は従来どおり常に exit 0。
process.exit(args.includes("--fail-on-due") && dueList.length > 0 ? 1 : 0);
