#!/usr/bin/env node
/**
 * Kindle の公開の予定（台帳の plans）を、KDP の週の枠（kindle-schedule.mjs の KDP_WEEKLY_NEW_TITLES）に沿って組み直す（外部通信なし）。
 * 予定が遅れた・上限の冊数が分かった・順番を変えたときに回し直す。
 *
 * npm run kindle-schedule — 組み直した場合の今後 4 週の予定と系列ごとの見通しを出すだけ。--commit で台帳に書く。--today YYYY-MM-DD で基準日を変える
 */
import { parseCliArgs } from '../lib/cli-args.mjs';
import { todayJst } from '../lib/jst-date.mjs';
import { loadKindleCatalog } from '../lib/kindle-catalog.mjs';
import { applyKindleSchedule, buildKindleSchedule, queueOutlook, slotWeekStart } from '../lib/kindle-schedule.mjs';
import { updateKindleCatalog } from '../lib/product-registry.mjs';

const args = parseCliArgs({ commit: { type: 'boolean' }, today: { type: 'string' } });
const today = args.today ?? todayJst();
const books = structuredClone(loadKindleCatalog());
const schedule = buildKindleSchedule(books, today);
const changed = applyKindleSchedule(books, schedule);
if (!schedule.publish.size) { console.error('[kindle-schedule] 公開の予定がある未提出の巻が 0 冊（検査不成立）'); process.exit(2); }

const byWeek = new Map();
for (const [id, date] of schedule.publish) byWeek.set(slotWeekStart(date), [...(byWeek.get(slotWeekStart(date)) ?? []), `${id}(${date.slice(5)})`]);
console.log(`[kindle-schedule] 基準日 ${today}・未提出 ${schedule.publish.size} 冊・日付が変わる予定 ${changed} 件`);
for (const [, list] of [...byWeek].slice(0, 4)) console.log(`  ${list.join(' ')}`);
for (const r of queueOutlook(books)) console.log(`  ${r.label}: ${r.count} 冊・最後 ${r.last}・期限 ${r.deadline}${r.late ? `・期限後 ${r.late} 冊` : ''}`);

if (args.commit) {
  updateKindleCatalog((catalog) => applyKindleSchedule(catalog.books, schedule));
  console.log('[kindle-schedule] 台帳に書いた（npm run check-products で確かめる）');
}
