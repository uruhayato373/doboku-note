#!/usr/bin/env node
/**
 * AI アシスタント経由の利用者と検索クリックを月ごとに並べ、AI クローラー許可の見直し条件を判定する（外部通信なし）。
 * 入力は事業記録（data/business/records の月次・全資格の GA4 aiAssistantUsers と GSC gscClicks）。
 * 欠測の月は 0 と読まず、判定不成立にする。--json で結果をそのまま出す。
 * exit: 0 判定できた（ok・review とも） / 2 検査不成立（月がそろっていない）
 *
 * npm run report-ai-referrals — AI アシスタント経由の利用者と検索クリックの月次推移と、AI クローラー許可（robots-ai-crawler-decision.md）の見直し条件の判定。月次レビューで読む。exit 2 は月がそろわず判定不成立
 */
import { records, currentRecords } from '../lib/business-direction.mjs';
import { judgeAiCrawler } from '../lib/ai-crawler-review.mjs';
import { REPO_ROOT } from '../lib/repository-paths.mjs';

const TAG = '[ai-referrals]';
const lastDay = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10);
const isMonth = (p) => p.startDate.endsWith('-01') && p.endDate === lastDay(p.startDate.slice(0, 7));

const all = currentRecords(records(REPO_ROOT), 'measurement').filter((r) => r.qualification === 'all' && r.subject === 'aggregate' && isMonth(r.period));
const byMonth = new Map();
for (const r of all) {
  const month = r.period.startDate.slice(0, 7);
  const row = byMonth.get(month) ?? { month };
  if (r.channel === 'GA4' && r.values?.aiAssistantUsers != null) row.aiUsers = r.values.aiAssistantUsers;
  if (r.channel === 'GSC' && r.values?.gscClicks != null) row.searchClicks = r.values.gscClicks;
  byMonth.set(month, row);
}
const verdict = judgeAiCrawler([...byMonth.values()]);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ checkedRecords: all.length, ...verdict }, null, 2));
} else {
  console.log(`${TAG} 月次の記録 ${all.length} 件を読んだ（${verdict.months.length} か月）`);
  for (const m of verdict.months) {
    const mark = m.bad == null ? '—' : m.bad ? 'AI 増えず・検索減' : '該当せず';
    console.log(`  ${m.month}  AI 経由 ${m.aiUsers ?? '欠測'} 人 / Google クリック ${m.searchClicks ?? '欠測'}  ${mark}`);
  }
  const label = { review: '見直しを判断する', ok: '継続', inconclusive: '判定不成立' }[verdict.state];
  console.log(`${TAG} ${label}: ${verdict.reason}`);
}
process.exit(verdict.state === 'inconclusive' ? 2 : 0);
