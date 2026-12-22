import { recentSales } from './backlog-sales.mjs';
/** 週次・管理画面・CLI 共通の集計。過去の終了理由は推測しない。 */
import { CLOSED_OUTCOMES, parseBacklog, pickTasks, WIP_LIMIT } from './backlog-lib.mjs';
import { buildGate } from './backlog-gate.mjs';
import { scheduleDate, splitLanes } from './backlog-lanes.mjs';

const age = (day, today) => Math.round((Date.parse(today) - Date.parse(day)) / 86400000);
const brief = ({ id, title, due, wait, resume, tier, filed }) => ({ id, title, due, wait, resume, tier, filed });

export function backlogStatus(text, entries, today) {
  const cards = parseBacklog(text);
  if (!cards.length || cards.some(c => !c.id) || !Array.isArray(entries)) throw new Error('台帳を取得できません');
  const { weekly } = buildGate(text, today);
  const picked = pickTasks(cards, { today, sold: recentSales(today), month: today.slice(0, 7), limit: cards.length });
  const queue = cards.filter(c => c.tier !== 'hold' && !c.wip && !c.wait && !picked.later.includes(c));
  const recent = entries.filter(e => age(e.at, today) >= 0 && age(e.at, today) < 28);
  const outcomes = (key) => recent.filter(e => e.outcome === key);
  const done = outcomes('done');
  const delivered = done.filter(e => e.delivery === 'implemented').length;
  const measured = new Set(entries.filter(e => e.outcome === 'reviewed').map(e => e.id));
  const allEffects = entries.filter(e => e.outcome === 'done' && e.effectDue);
  const effects = allEffects.filter(e => e.effectDue <= today);
  const effectBrief = e => ({ id: e.id, title: e.task, due: e.effectDue });
  const pending = effects.filter(e => !measured.has(e.id));
  const compare = (a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') ||
    (a.filed ?? '9999').localeCompare(b.filed ?? '9999');
  const decisions = cards.filter(c => weekly.decisions.some(d => d.id === c.id)).sort(compare);
  const aged = queue.filter(c => age(c.filed, today) > 30);
  const dueIds = new Set([...weekly.overdue, ...weekly.dueSoon].map(d => d.id));
  const closed = recent.filter(e => CLOSED_OUTCOMES.has(e.outcome));
  const started = closed.filter(e => e.filed && age(e.filed, today) >= 0 && age(e.filed, today) < 28);
  const open = cards.filter(c => age(c.filed, today) >= 0 && age(c.filed, today) < 28);
  const tracked = started.length + open.length;
  const inWeek = (day) => day && age(day, today) >= 0 && age(day, today) < 7;
  // 同じ週に起票して閉じたカードも起票に数える（id の重複は閉じ直し）
  const closed7 = new Map(closed.filter(e => inWeek(e.at)).map(e => [e.id, e]));
  const lanes = Object.fromEntries(Object.entries(splitLanes(cards, today))
    .map(([k, list]) => [k, list.map(c => ({ ...brief(c), date: scheduleDate(c, today) }))]));
  return {
    lanes,
    today, total: cards.length, limit: WIP_LIMIT, wip: cards.filter(c => c.wip).map(brief),
    recommendations: picked.run.slice(0, 5).map(c => ({ ...brief(c), priority: c.priority })),
    ready: queue.length, aged: aged.sort(compare).map(brief), waiting: picked.waiting.sort(compare).map(brief),
    hold: picked.holdTotal, later: picked.laterTotal, decisions: decisions.map(brief),
    due: cards.filter(c => dueIds.has(c.id)).sort(compare).map(brief),
    overdue: weekly.overdue.length, critical: queue.filter(c => c.tier === 'high' && c.kind === '不具合').map(brief),
    flow: { filed7: cards.filter(c => inWeek(c.filed)).length + [...closed7.values()].filter(e => inWeek(e.filed)).length,
      closed7: closed7.size, days: 28, implemented: delivered, unclassified: done.length - delivered,
      cleanup: outcomes('swept').length, merged: outcomes('merged').length, dropped: outcomes('dropped').length,
      reopened: outcomes('reopened').length, tracked,
      // 過去の履歴に起票日がなければ分母を復元できない。
      completionRate: !tracked || cards.some(c => !c.filed) || closed.some(e => !e.filed) ? null :
        Math.round(100 * started.filter(e => e.delivery === 'implemented').length / tracked) },
    effects: { due: effects.length, reviewed: effects.length - pending.length,
      pending: pending.map(effectBrief),
      upcoming: allEffects.filter(e => e.effectDue > today && !measured.has(e.id)).map(effectBrief).sort(compare) },
  };
}
