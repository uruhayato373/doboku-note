/**
 * backlog-lanes.mjs — 未完了カードを「今やる・運営者待ち・日付待ち」の 3 区分に分ける唯一の判定（純関数）。
 * 管理画面 /todo・backlog status が使う。タグは増やさず、[進行中]・[時期:]・[待ち:]・[期日:]・🟣 から導く。
 * 日付が来たカードは台帳を書き換えなくても「今やる」（人の判断が要るものは「運営者待ち」）へ移る。
 */
import { parseWhen } from './backlog-lib.mjs';

export const LANES = { now: '今やる', operator: '運営者待ち', scheduled: '日付待ち' };
const ISO = /\d{4}-\d{2}-\d{2}/;

/** 待ちカードを見直す日。期日、再開条件の「確認 日付」、再開条件の最初の日付の順に採る。 */
export function checkDate({ due, resume }) {
  return due ?? resume?.match(/確認\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? resume?.match(ISO)?.[0] ?? null;
}

/** 運営者の手が要る待ちか。観測だけは日付が来ればエージェントが確かめられる。 */
export const needsOperator = card => Boolean(card.wait) && card.wait !== '観測';

/** @returns {'now'|'operator'|'scheduled'} */
export function laneOf(card, today) {
  if (card.wip) return 'now';
  if (parseWhen(card.when)?.start > today.slice(0, 7)) return 'scheduled';
  if (needsOperator(card)) return 'operator';
  const check = checkDate(card);
  if (card.wait && (!check || check > today)) return 'scheduled';
  return card.tier === 'hold' ? 'operator' : 'now';
}

/** 次に見る日。見直す日が無ければ、まだ来ていない開始月。どちらも無ければ null（予定になっていない）。 */
export function scheduleDate(card, today) {
  const start = parseWhen(card.when)?.start;
  return checkDate(card) ?? (start > today.slice(0, 7) ? start : null);
}

/** 区分ごとのカード。運営者待ちと日付待ちは日付の早い順（日付なしは最後）。 */
export function splitLanes(cards, today) {
  const out = Object.fromEntries(Object.keys(LANES).map(k => [k, []]));
  for (const c of cards) out[laneOf(c, today)].push(c);
  const byDate = (a, b) => (scheduleDate(a, today) ?? '9999').localeCompare(scheduleDate(b, today) ?? '9999') || a.id.localeCompare(b.id);
  out.operator.sort(byDate);
  out.scheduled.sort(byDate);
  return out;
}
