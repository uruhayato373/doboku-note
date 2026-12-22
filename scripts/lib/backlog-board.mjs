/**
 * backlog-board.mjs — 管理画面 /todo と CLI が同じ台帳から「全件の着手順・終了後の追跡・確認候補・
 * 操作に足りない根拠」を引く純関数。順位は pickTasks、今日の選定は dailyPlan、集計は backlogStatus を
 * そのまま使い、ここでは並べ直しと突き合わせだけを行う（判定を画面側に書かない）。
 * 履歴に無い属性は推測で埋めない。読めない入力は投げる（0 件にしない）。
 */
import { CLOSED_OUTCOMES, parseBacklog, parseWhen, pickTasks } from './backlog-lib.mjs';
import { priorityFor } from './backlog-priority.mjs';
import { dailyPlan } from './backlog-daily.mjs';
import { checkDate, laneOf, scheduleDate } from './backlog-lanes.mjs';
import { backlogStatus } from './backlog-status.mjs';
import { recentSales } from './backlog-sales.mjs';

const ID = /DN-\d{4}/g;
const EXP = /EXP-\d{3}/g;
const uniq = list => [...new Set(list)];

/** 順位が付かない理由。付くカードは null。 */
function unrankedReason(card, month) {
  if (card.wip) return '進行中（担当が付いている）';
  if (card.wait) return card.wait + '待ち';
  if (card.tier === 'hold') return '判断待ち（運営者の判断が先）';
  const when = parseWhen(card.when);
  if (when && when.start > month) return '開始月が先（' + when.start + '）';
  return null;
}

/**
 * 全カードの着手順。position は着手できるカードだけに 1 から付く（進行枠が満杯でも順位は出す）。
 * @returns {Array<{id,title,lane:'now'|'operator'|'scheduled',date:string|null,position:number|null,unranked:string|null,priority,check:string|null}>}
 */
export function rankAll(cards, { today, sold }) {
  const month = today.slice(0, 7);
  const run = pickTasks(cards.filter(c => !c.wip), { today, sold, month, limit: cards.length }).run;
  const position = new Map(run.map((c, i) => [c.id, i + 1]));
  return cards.map(card => ({
    id: card.id, title: card.title, lane: laneOf(card, today), date: scheduleDate(card, today),
    position: position.get(card.id) ?? null,
    unranked: position.has(card.id) ? null : unrankedReason(card, month) ?? '分類できない（台帳の検査を確認）',
    priority: priorityFor(card, { today, sold }),
    check: card.wait ? checkDate(card) : null,
  }));
}

/** ID ごとの履歴（記録順のまま。同じ日の複数の記録も消さない）。統合先・再発元として出てくる記録も含む。 */
export function historyOf(entries, id) {
  return entries.filter(e => e.id === id || e.into === id || e.previousId === id);
}

/**
 * 台帳に残っていない ID の終了記録。最後の終了記録を採り、統合先・再発先・効果判定は記録があるものだけ返す。
 * @returns {Array<{id,title,outcome,at,into,reopenWhen,reopenedAs,effectDue,reviewedAt,events:number}>}
 */
export function closedTasks(cards, entries) {
  const open = new Set(cards.map(c => c.id));
  const byId = new Map();
  for (const e of entries) {
    if (!e.id || open.has(e.id)) continue;
    if (!byId.has(e.id)) byId.set(e.id, []);
    byId.get(e.id).push(e);
  }
  const out = [];
  for (const [id, events] of byId) {
    const closed = events.filter(e => CLOSED_OUTCOMES.has(e.outcome)).at(-1);
    if (!closed) continue;
    const reviewed = events.find(e => e.outcome === 'reviewed');
    const reopened = entries.filter(e => e.outcome === 'reopened' && e.previousId === id).map(e => e.id);
    out.push({
      id, title: closed.task ?? null, outcome: closed.outcome, at: closed.at ?? null,
      into: closed.into ?? null, reopenWhen: closed.reopenWhen ?? null, reopenedAs: reopened,
      effectDue: closed.effectDue ?? null, reviewedAt: reviewed?.at ?? null, events: events.length,
    });
  }
  return out.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '') || b.id.localeCompare(a.id));
}

/**
 * 取りこぼしの確認候補。根拠と対処先を添えるだけで、状態は変えない。
 * @returns {Array<{kind:string,id:string,basis:string,action:string}>}
 */
export function oversights({ cards, entries, claims, today, pendingEffects }) {
  const out = [];
  const add = (kind, id, basis, action) => out.push({ kind, id, basis, action });
  const open = new Map(cards.map(c => [c.id, c]));
  const closedAt = new Map();
  for (const e of entries) if (e.id && CLOSED_OUTCOMES.has(e.outcome) && !open.has(e.id)) closedAt.set(e.id, e);
  const logged = new Set(entries.map(e => e.id).filter(Boolean));
  const known = id => open.has(id) || logged.has(id);

  for (const c of cards) {
    if (c.due && c.due < today) add('期限超過', c.id, '期日 ' + c.due, '完了の証拠か、進められない理由と次の確認日を記録する');
    if (c.wait) {
      const check = checkDate(c);
      if (!check) add('確認日なし', c.id, c.wait + '待ち／' + (c.resume ?? '再開条件なし'), 'wait で再開条件に「確認 YYYY-MM-DD」を付け直す');
      else if (check <= today) add('確認日が来た待ち', c.id, '確認日 ' + check + '／' + (c.resume ?? ''), '再開条件が満たされたか確かめ、resume するか wait で日付を付け直す');
      const done = uniq((c.resume ?? '').match(ID) ?? []).filter(id => closedAt.has(id));
      if (done.length) {
        add('前提が終了した待ち', c.id, done.map(id => id + '（' + closedAt.get(id).outcome + ' ' + closedAt.get(id).at + '）').join('・') + ' が終了済み',
          c.wait === '承認' ? '承認は別に要る。運営者の判断を確かめる（自動では解除しない）' : '再開条件を読み直し、満たされていれば resume する');
      }
    }
    const claim = claims.find(k => k.id === c.id);
    if (c.wip && !claim) add('担当の矛盾', c.id, '台帳は進行中だが担当の記録が無い', '担当者が release --orphan で外すか claim し直す');
    for (const id of uniq((c.body ?? '').match(ID) ?? [])) {
      if (id !== c.id && !known(id)) add('履歴のない参照', c.id, '本文が ' + id + ' を指すが、台帳にも履歴にも無い（終了の記録を残さずに消えた番号を含む）', '番号の誤記でないかを確かめる。終了の経緯は git の履歴で引く');
    }
  }
  for (const k of claims) {
    const card = open.get(k.id);
    if (!card) add('担当の矛盾', k.id, '担当の記録（' + k.owner + '）があるがカードが無い', '担当者が release --orphan で外す');
    else if (!card.wip) add('担当の矛盾', k.id, '担当の記録（' + k.owner + '）があるが台帳は進行中でない', '担当者が claim し直すか release --orphan で外す');
  }
  for (const e of entries) {
    if (e.outcome === 'merged' && e.into && !known(e.into)) add('履歴のない参照', e.id, '統合先 ' + e.into + ' が台帳にも履歴にも無い', '統合先の番号を履歴で確かめる');
  }
  for (const e of pendingEffects) add('実装済みで未計測', e.id, '効果判定日 ' + e.due + ' を過ぎて判定の記録が無い', '計測値を読み、review で結論を記録する');
  return out;
}

/**
 * 画面 1 回分の読み取り。一覧と詳細は必ずこの 1 つの結果から描く（別の時点の台帳を混ぜない）。
 * experiments が読めないときは daily を null にして理由を返す（0 件にしない）。
 * @param {{text:string, entries:any[], claims?:any[], experiments:any, today:string, claimed?:any[], sold?:Set<string>}} input
 */
export function backlogBoard({ text, entries, claims = [], experiments, today, claimed = [], sold = recentSales(today) }) {
  const cards = parseBacklog(text);
  const status = backlogStatus(text, entries, today);
  let daily = null;
  let dailyError = null;
  try {
    daily = dailyPlan({ text, entries, experiments, today, claimed, sold });
  } catch (error) {
    dailyError = error.message;
  }
  const busy = new Set([...claimed.map(c => c.id), ...status.wip.map(c => c.id)]);
  const capacity = Math.max(0, status.limit - busy.size);
  const rank = rankAll(cards, { today, sold });
  const refs = Object.fromEntries(cards.map(c => [c.id, {
    experiments: uniq((c.title + '\n' + (c.body ?? '')).match(EXP) ?? []),
    tasks: uniq((c.body ?? '').match(ID) ?? []).filter(id => id !== c.id),
  }]));
  return {
    today, status, daily, dailyError, capacity, rank, refs,
    ranked: rank.filter(r => r.position != null).length,
    closed: closedTasks(cards, entries),
    oversights: oversights({ cards, entries, claims, today, pendingEffects: status.effects.pending }),
  };
}
