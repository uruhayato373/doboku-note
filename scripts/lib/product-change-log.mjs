/**
 * product-change-log.mjs — note のマガジンの公開状態の記録（note.magazines の過去の版）から、価格・題名・説明・収録の変更を取り出し、
 * 実験や前後比較の期間に「ほかの変更」が重なっていないかを調べる（純関数。過去の版の読み込みは呼び出し側）。
 * ---------------------------------------------------------------------------
 * 日付の扱い: 変更した日そのものは note が出さない。記録の取得時刻から「前回の取得より後・今回の取得まで」としか言えないので、
 *   changedAfter / observedBy の幅で持つ。Git のコミット日は記録を保存した日で、公開日ではない（使わない）。
 * 判定: 期間に重なる変更が、比べたい変更のほかに 1 つでもあれば isolated:false（単独の効果と読まない）。
 *   幅が期間の境目をまたぐ変更は side:'unknown'。記録が無い期間があれば gaps に出し、「変更なし」と読まない。
 * 読み手: scripts/reports/compare-note-sales.mjs・measure-experiments.mjs。
 * ---------------------------------------------------------------------------
 */
import { jstDayOf } from './jst-date.mjs';

const KIND_LABELS = { price: '価格', title: '題名', description: '説明', members: '収録', added: '新規', removed: '取り下げ' };
export const changeLabel = (kind) => KIND_LABELS[kind] ?? kind;

const keysOf = (m) => (m.notes ?? []).map((n) => n.key);

/** 2 つの版の差。戻り値の日付は JST の日 */
export function diffSnapshots(prev, next) {
  const span = { changedAfter: jstDayOf(prev.fetchedAt), observedBy: jstDayOf(next.fetchedAt) };
  const before = new Map(prev.magazines.map((m) => [m.key, m]));
  const after = new Map(next.magazines.map((m) => [m.key, m]));
  const out = [];
  const push = (m, kind, from, to) => out.push({ key: m.key, productId: m.sotId ?? null, kind, from, to, ...span });
  for (const m of next.magazines) {
    const old = before.get(m.key);
    if (!old) { push(m, 'added', null, keysOf(m).length); continue; }
    if (old.price !== m.price) push(m, 'price', old.price, m.price);
    if (old.name !== m.name) push(m, 'title', old.name, m.name);
    if ((old.description ?? '') !== (m.description ?? '')) push(m, 'description', null, null);
    // 記事の一覧が取れていない版（notes なし）は、収録の変更と読まない
    if (old.notes && m.notes) {
      const a = keysOf(old), b = keysOf(m);
      const gained = b.filter((k) => !a.includes(k)).length, lost = a.filter((k) => !b.includes(k)).length;
      if (gained || lost) push(m, 'members', a.length, b.length);
    }
  }
  for (const m of prev.magazines) if (!after.has(m.key)) push(m, 'removed', keysOf(m).length, null);
  return out;
}

/** 取得時刻の順に並べた版から変更の一覧を作る。同じ時刻の版は 1 つとして扱う */
export function changeLog(snapshots) {
  const sorted = [...new Map(snapshots.filter((s) => s?.fetchedAt && s.magazines?.length).map((s) => [s.fetchedAt, s])).values()]
    .sort((a, b) => a.fetchedAt.localeCompare(b.fetchedAt));
  return {
    changes: sorted.slice(1).flatMap((s, i) => diffSnapshots(sorted[i], s)),
    observedDays: sorted.map((s) => jstDayOf(s.fetchedAt)),
  };
}

/** 変更が期間のどちら側で起きたか。pre / between / post / outside、幅が境目をまたげば unknown */
export function sideOf(change, { pre, post }) {
  // changedAfter の日の取得時刻より後なので、その日のうちの変更もありうる
  const from = change.changedAfter, to = change.observedBy;
  if (to < pre.startDate || from > post.endDate) return 'outside';
  if (from >= pre.startDate && to <= pre.endDate) return 'pre';
  if (from > pre.endDate && to < post.startDate) return 'between';
  if (from >= post.startDate && to <= post.endDate) return 'post';
  return 'unknown';
}

/**
 * @param {{ log: { changes: any[], observedDays: string[] }, windows: { pre: any, post: any }, targets: (c: any) => boolean, controls?: (c: any) => boolean, intended?: { kinds: string[], day: string } | null }} input
 *   intended は比べたい変更（種類と反映日）。それ以外の変更が期間に重なれば単独の効果と読まない
 */
export function concurrentChanges({ log, windows, targets, controls = () => false, intended = null }) {
  const isIntended = (c) => Boolean(intended) && intended.kinds.includes(c.kind) && c.changedAfter <= intended.day && c.observedBy >= intended.day;
  const inPeriod = log.changes.map((c) => ({ ...c, side: sideOf(c, windows) })).filter((c) => c.side !== 'outside');
  const mine = inPeriod.filter(targets);
  const others = mine.filter((c) => !isIntended(c));
  const control = inPeriod.filter((c) => !targets(c) && controls(c));
  const days = log.observedDays;
  const gaps = [];
  if (!days.length) gaps.push('公開状態の記録が無い');
  else {
    if (days[0] > windows.pre.startDate) gaps.push(`${windows.pre.startDate}〜${days[0]} の記録が無い`);
    if (days.at(-1) < windows.post.endDate) gaps.push(`${days.at(-1)} より後の記録が無い`);
  }
  const reasons = [];
  if (others.length) reasons.push(`同じ商品にほかの変更 ${others.length} 件（${[...new Set(others.map((c) => changeLabel(c.kind)))].join('・')}）`);
  if (others.some((c) => c.side === 'unknown')) reasons.push('変更日が期間の境目をまたぎ、前後のどちらか分からない変更がある');
  if (control.length) reasons.push(`比べる相手の商品にも変更 ${control.length} 件`);
  if (gaps.length) reasons.push(gaps.join(' / '));
  if (intended && !mine.some(isIntended)) reasons.push(`比べたい変更（${intended.kinds.map(changeLabel).join('・')}・${intended.day}）が公開状態の記録で確かめられない`);
  return { isolated: reasons.length === 0, reasons, changes: mine, controlChanges: control, gaps };
}
