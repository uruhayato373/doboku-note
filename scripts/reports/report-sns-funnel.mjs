#!/usr/bin/env node
/** 最新の GA4 レポート（campaign・campaign-note-cta）だけを読む。書き込みはしない。exit 2 = 取得が無い・打ち切り。 */
// npm run report-sns-funnel — SNS の utm_campaign 別のサイトセッション（分母）と教材クリックを表示（共有リンクは別行）
import { listReports } from '../lib/metric-reports.mjs';
import { campaignNames } from '../lib/metric-status.mjs';
import { buildSnsFunnel } from '../lib/sns-funnel.mjs';
import { REPO_ROOT as ROOT } from '../lib/repository-paths.mjs';

const campaign = listReports(ROOT, 'ga4.campaign')[0];
const cta = listReports(ROOT, 'ga4.campaign-note-cta')[0];
const same = (a, b) => a.data.meta.startDate === b.data.meta.startDate && a.data.meta.endDate === b.data.meta.endDate;
if (!campaign || !cta || !same(campaign, cta) || campaign.data.meta.truncated || cta.data.meta.truncated) {
  console.error('[report-sns-funnel] 同じ期間の campaign と campaign-note-cta が揃っていないか、打ち切られている（検査不成立）');
  process.exit(2);
}
const { rows, definedWithoutRows } = buildSnsFunnel({ campaigns: campaign.data.rows, clicks: cta.data.rows, xNames: campaignNames(ROOT, 'x-campaigns'), videoNames: campaignNames(ROOT, 'video-packs') });
console.log(`GA4 ${campaign.data.meta.startDate}〜${campaign.data.meta.endDate}（${campaign.ref}）`);
console.log('媒体 / utm_campaign / サイトのセッション / 教材クリック');
for (const r of rows) console.log(`${r.group} / ${r.campaign} / ${r.sessions} / ${r.noteClicks}`);
console.log(`一致 ${rows.length} 件。X・動画の定義済みで行が無いキャンペーン ${definedWithoutRows} 件（未公開・期間外・計測なしを区別できないので 0 にしない）`);
console.log('投稿ごとの節の閲覧・演習開始・自己点検と、販売先へ直接の移動・購入は、この取得には無い（未計測）');
