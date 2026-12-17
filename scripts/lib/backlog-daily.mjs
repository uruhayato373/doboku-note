/**
 * 毎日の着手対象を決める（純関数・読み取りだけ）。優先順位は pickTasks、効果の期限は backlogStatus と
 * judgeLedger の結果をそのまま使い、ここでは「今日、誰が何をするか」に並べ替えるだけにする。
 */
import { parseBacklog, pickTasks } from './backlog-lib.mjs';
import { backlogStatus } from './backlog-status.mjs';
import { judgeLedger } from './experiment-due.mjs';
import { recentSales } from './backlog-sales.mjs';

const ISO = /\d{4}-\d{2}-\d{2}/;
const STALL_DAYS = 3;
const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

/** 待ちカードを見直す日。期日、再開条件の「確認 日付」、再開条件の最初の日付の順に採る。 */
export function checkDate({ due, resume }) {
  return due ?? resume?.match(/確認\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? resume?.match(ISO)?.[0] ?? null;
}

// 区分ごとの次の行動と停止条件。順番がそのまま着手の順になる。
const LANES = {
  緊急不具合: ['claim して再現し、直して回帰テストを足す', '公開・送信・課金・削除が要る所で止め、wait（承認）にする'],
  期限: ['claim して完了条件まで進める', '期日だけを延ばさない。進められない理由と次の確認日を wait に残す'],
  再開確認: ['再開条件が満たされたかを確かめ、満たされたら resume して claim する', '満たされていなければ wait で次の確認日を付け直す'],
  効果判定: ['基準値・対象・分母・期間をそろえて読み、結論を記録する', '欠測を0と扱わない。実験を閉じる・既定を変える判断は運営者に残す'],
  通常: ['claim して完了条件まで進める', '1件が1日で終わらないときは残件を分けて起票し、release する'],
};
const laneOf = ({ priority }) => ['緊急不具合', '期限', '通常'][priority.lane];
const item = (lane, owner, target, extra = {}) => ({ lane, owner, id: target.id, title: target.title,
  due: target.due ?? null, where: target.verify ?? target.where ?? 'カード本文の完了条件',
  next: LANES[lane][0], stop: LANES[lane][1], ...extra });

/**
 * claimed: 別の作業ツリーで担当中の { id, owner, root }。limit: 今日まとめて着手する件数。
 * 返り値の scanned が 0 になる入力は検査不成立として投げる。
 */
export function dailyPlan({ text, entries, experiments, today, claimed = [], limit = 2, sold = recentSales(today) }) {
  const status = backlogStatus(text, entries, today);
  if (!Array.isArray(experiments) || !experiments.length) throw new Error('実験台帳を取得できません');
  const cards = parseBacklog(text);
  const busy = new Set([...claimed.map(c => c.id), ...status.wip.map(c => c.id)]);
  // 同じ日の再実行で二重に着手・記録しない
  const handled = new Set(entries.filter(e => e.at === today).map(e => e.id));
  const open = c => !busy.has(c.id) && !handled.has(c.id);
  const picked = pickTasks(cards, { today, sold, month: today.slice(0, 7), limit: cards.length });
  const ordered = [];
  const operator = [];
  const stalled = [];

  // WIP が上限でも候補は見せる（着手できるかは capacity で示す）
  const ready = picked.run.length ? picked.run : pickTasks(cards.filter(c => !c.wip),
    { today, sold, month: today.slice(0, 7), limit: cards.length }).run;
  for (const card of ready.filter(open)) ordered.push(item(laneOf(card), 'エージェント', card, { priority: card.priority }));

  const waiting = picked.waiting.map(c => ({ ...c, check: checkDate(c) }));
  for (const card of waiting.filter(c => c.check && c.check <= today && open(c))) {
    const seen = entries.some(e => e.id === card.id && e.outcome === 'observed' && days(e.at, today) < STALL_DAYS && days(e.at, today) >= 0);
    const human = card.wait === '承認' || card.wait === 'ログイン';
    const row = item('再開確認', human ? '運営者' : 'エージェント', card, { due: card.check, where: card.resume });
    (seen ? stalled : human ? operator : ordered).push(row);
  }

  for (const e of status.effects.pending.filter(open)) {
    ordered.push(item('効果判定', 'エージェント', { ...e, where: 'npm run backlog -- show ' + e.id }, { next: '計測値を読み、backlog review で結論を記録する' }));
  }
  const now = Date.parse(today + 'T12:00:00+09:00');
  const ledger = judgeLedger(experiments, now);
  const touched = new Set(experiments.filter(e => [e.history?.at(-1)?.date, e.history?.at(-1)?.at].some(d => d?.slice(0, 10) === today)).map(e => e.id));
  for (const e of ledger.due) {
    const kinds = e.reasons.map(r => r.kind);
    const human = kinds.includes('PENDING') || kinds.includes('DECIDE_DUE');
    if (!human && touched.has(e.id)) continue;
    const row = item('効果判定', human ? '運営者' : 'エージェント', { id: e.id, title: e.title, due: e.nextCheckDate, where: e.review });
    if (human) row.next = e.reasons.find(r => ['PENDING', 'DECIDE_DUE'].includes(r.kind)).detail;
    (human ? operator : ordered).push(row);
  }

  const rank = Object.keys(LANES);
  // sort は安定なので、同じ区分の中は pickTasks の並びが残る
  ordered.sort((a, b) => rank.indexOf(a.lane) - rank.indexOf(b.lane));
  const capacity = Math.max(0, status.limit - busy.size);
  return {
    today, scanned: { cards: cards.length, experiments: ledger.items.length, entries: entries.length },
    limit, capacity, run: ordered.slice(0, Math.min(limit, capacity)), next: ordered.slice(Math.min(limit, capacity)),
    counts: Object.fromEntries(rank.map(l => [l, ordered.filter(r => r.lane === l).length])),
    operator, stalled, claimed, wip: status.wip,
    handled: cards.filter(c => handled.has(c.id)).map(c => c.id),
    undated: waiting.filter(c => !c.check).map(({ id, title, wait, resume }) => ({ id, title, wait, resume })),
    nextChecks: waiting.filter(c => c.check > today).sort((a, b) => a.check.localeCompare(b.check)).slice(0, 5)
      .map(({ id, title, check }) => ({ id, title, check })),
  };
}
