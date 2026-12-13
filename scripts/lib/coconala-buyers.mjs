/**
 * coconala-buyers.mjs — 購入者ごとの伴走記録（data/coconala/buyers.json）の判定（純関数）
 * ---------------------------------------------------------------------------
 * check-coconala-orders.mjs が読む。ファイルも時計も触らない（nowMs を引数で受ける）。
 *   - 数え方: quota.used は「添削結果を返した本数（月額は正式な納品を最後まで使わず通常メッセージで返すため、それも数える）／回答した問い数」。着手中・受領だけでは数えない
 *     （1本目の返却前は used:0＋未完了の約束で表す）。書き直しの再確認は数えない
 *   - 期限: promises[].dueBy が日付だけなら JST のその日の終わり（23:59:59.999）まで。時刻つきならその時刻まで
 *   - 継続の約束（standing:true）は期限が無く、果たすまで「未完了」に出し続ける（期限切れにはならない）
 * 真実源: .claude/knowledge/reference/coconala-operations.md「購入者ごとの伴走記録」
 * ---------------------------------------------------------------------------
 */

import { jstDayOf } from './jst-date.mjs';

const JST_OFFSET = '+09:00';

/** dueBy を ms にする。日付だけ → その日の終わり（JST）。不正・未設定は null */
export function dueMs(dueBy) {
  if (!dueBy || typeof dueBy !== 'string') return null;
  const s = /^\d{4}-\d{2}-\d{2}$/.test(dueBy) ? `${dueBy}T23:59:59.999${JST_OFFSET}` : dueBy;
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : ms;
}

/** いま有効な定期か。periodEnd が null（未確認）なら有効側に倒す（落とすより surface する） */
export function isSubscriptionActive(sub, nowMs) {
  if (!sub) return false;
  if (!sub.periodEnd) return true;
  return sub.periodEnd >= jstDayOf(nowMs);
}

/**
 * 未完了の約束。
 * @returns {{buyer:string, promise:object, overdue:boolean, hoursLeft:number|null}[]}
 */
export function openPromises(buyers, nowMs) {
  const out = [];
  for (const b of buyers ?? []) {
    for (const p of b.promises ?? []) {
      if (p.status !== 'open') continue;
      const due = p.standing ? null : dueMs(p.dueBy);
      out.push({
        buyer: b.buyer,
        promise: p,
        overdue: due !== null && due < nowMs,
        hoursLeft: due === null ? null : (due - nowMs) / 3_600_000,
      });
    }
  }
  return out;
}

/**
 * 有効な定期ごとの残り枠。枠の無い項目（null）は出さない。
 * @returns {{buyer:string, serviceId:string, periodStart:string, periodEnd:string|null, items:{key:string, label:string, limit:number, used:number, remaining:number}[]}[]}
 */
export function remainingQuota(buyers, nowMs) {
  const LABELS = { tensaku: '添削', takuitsuQuestions: '択一の質問' };
  const out = [];
  for (const b of buyers ?? []) {
    const sub = b.subscription;
    if (!isSubscriptionActive(sub, nowMs)) continue;
    const items = Object.entries(LABELS)
      .filter(([k]) => sub.quota?.[k])
      .map(([k, label]) => ({ key: k, label, limit: sub.quota[k].limit, used: sub.quota[k].used, remaining: sub.quota[k].limit - sub.quota[k].used }));
    out.push({ buyer: b.buyer, serviceId: sub.serviceId, periodStart: sub.periodStart, periodEnd: sub.periodEnd ?? null, items });
  }
  return out;
}

/**
 * いま動いているトークルーム。snapshot にあれば snapshot が正（tab:'open'）、無ければ orders.json の status !== 'closed'。
 * @returns {{talkroomId:string, serviceId:string|null}[]}
 */
export function activeTalkrooms(snapOrders, logOrders) {
  const snaps = Array.isArray(snapOrders) ? snapOrders : [];
  const logs = Array.isArray(logOrders) ? logOrders : [];
  const inSnap = new Set(snaps.map((s) => String(s.talkroomId)));
  const out = new Map();
  for (const s of snaps) {
    if (s.tab === 'open') out.set(String(s.talkroomId), { talkroomId: String(s.talkroomId), serviceId: s.serviceId ?? null });
  }
  for (const l of logs) {
    const id = String(l.talkroomId ?? '');
    if (!id || inSnap.has(id) || l.status === 'closed') continue;
    out.set(id, { talkroomId: id, serviceId: l.serviceId ?? null });
  }
  return [...out.values()];
}

/** 伴走台帳に載っていない有効トークルーム（新しいリピーターの追加漏れ） */
export function unregisteredRooms(active, buyers) {
  const known = new Set((buyers ?? []).flatMap((b) => (b.talkrooms ?? []).map(String)));
  return (active ?? []).filter((r) => !known.has(String(r.talkroomId)));
}

/** 有効な定期のトークルームなのに、購入者の subscription がそれを指していない */
export function subscriptionMismatches(active, buyers) {
  const out = [];
  for (const r of active ?? []) {
    if (!/-monthly$/.test(r.serviceId ?? '')) continue;
    const b = (buyers ?? []).find((x) => (x.talkrooms ?? []).map(String).includes(String(r.talkroomId)));
    if (b && b.subscription?.talkroomId !== r.talkroomId) out.push({ buyer: b.buyer, talkroomId: r.talkroomId, serviceId: r.serviceId });
  }
  return out;
}

/** 台帳の talkroom が orders.json に無い（誤記） */
export function talkroomsMissingFromLog(buyers, logOrders) {
  const logged = new Set((logOrders ?? []).map((l) => String(l.talkroomId)));
  const out = [];
  for (const b of buyers ?? []) for (const t of b.talkrooms ?? []) if (!logged.has(String(t))) out.push({ buyer: b.buyer, talkroomId: String(t) });
  return out;
}

/** 台帳の構造の不整合（スキーマ検査を通った後の保険ではなく、スキーマを持たない呼び出し向けの最小検査） */
export function validateBuyers(buyers) {
  const violations = [];
  const seenBuyer = new Set();
  const seenRoom = new Map();
  for (const b of buyers ?? []) {
    if (seenBuyer.has(b.buyer)) violations.push(`buyers.json: ${b.buyer} が重複しています`);
    seenBuyer.add(b.buyer);
    for (const t of b.talkrooms ?? []) {
      if (seenRoom.has(t)) violations.push(`buyers.json: talkroom ${t} が ${seenRoom.get(t)} と ${b.buyer} の両方にあります`);
      seenRoom.set(t, b.buyer);
    }
    for (const [k, q] of Object.entries(b.subscription?.quota ?? {})) {
      if (q && q.used > q.limit) violations.push(`buyers.json: ${b.buyer} の ${k} が上限超過（used ${q.used} / limit ${q.limit}）`);
    }
  }
  return violations;
}
