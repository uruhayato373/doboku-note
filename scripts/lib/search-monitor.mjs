/**
 * search-monitor.mjs — 検索の日次監視の判定（依存ゼロ・純関数）。日別の履歴 gsc.daily・ga4.daily と設定 config.search-monitor から、
 * 変動・案件（発生→継続→復旧）・データの欠けを出す唯一の実装。
 *
 * 案件は保存しない。日別の履歴を古い確定日から順に再生して毎回作り直すので、再実行・遅れて取れた日・同じ終端の二重計上で
 * 件数や開始日がずれない。人の裁定（季節差として解除・担当・次回日）だけを gsc.search-decisions に残して重ねる。
 * 「データが欠けて判定できない」と「検索が悪化した」は別の欄で返す（欠けを正常にも悪化にもしない）。
 * 順位差は当週−前週で、正が悪化。平均順位は Σ(表示×順位)/Σ表示。
 */
import { addDays, calendarDate } from './gsc-date-range.mjs';
import { todayJst } from './jst-date.mjs';
import { medianOrZero } from './stats.mjs';

/** 速報（当日ページ）以外の URL をどの入口に数えるか */
export function segmentOf(path) {
  const exam = /^\/exam\/([^/]+)/.exec(path);
  if (exam) return `exam/${exam[1]}`;
  const top = /^\/(practice|standards|laws|topics)(?:\/|$)/.exec(path);
  return top ? top[1] : 'other';
}
export const isPastExam = (path) => /^\/exam\/[^/]+\/(?:past-exams|primary|secondary)(?:\/|$)/.test(path);

export const SEGMENT_LABELS = { practice: '実務', standards: '基準書', laws: '法令', topics: 'トピック', other: 'その他' };

const empty = () => ({ clicks: 0, impressions: 0, positionSum: 0 });
const addTo = (acc, r) => {
  acc.clicks += r.clicks;
  acc.impressions += r.impressions;
  acc.positionSum += r.positionSum ?? r.position * r.impressions;
  return acc;
};
const finish = (s) => ({ clicks: s.clicks, impressions: s.impressions, position: s.impressions ? s.positionSum / s.impressions : null, ctr: s.impressions ? s.clicks / s.impressions : null });

/** 母集団の名前 → 1 日分の値の取り出し。無い日は null（欠測）、その日に行が無い区分は 0 */
function pick(day, scope) {
  if (!day) return null;
  if (scope === 'all') return day.property;
  if (scope.startsWith('device:')) return day.devices?.[scope.slice(7)] ?? empty();
  const flash = Object.values(day.flash ?? {});
  if (scope === 'flash') return flash.reduce(addTo, empty());
  if (scope === 'regular') return Object.values(day.segments ?? {}).reduce(addTo, empty());
  if (scope === 'past-exam') return day.pastExam ?? empty();
  if (scope.startsWith('segment:')) return day.segments?.[scope.slice(8)] ?? empty();
  throw new Error(`母集団が分からない: ${scope}`);
}

const indexDays = (history) => (history instanceof Map ? history : new Map((history?.days ?? []).map((d) => [d.date, d])));

/** 終端 end までの n 日の合計。1 日でも欠けていれば { missing } */
export function windowStats(history, scope, end, n) {
  const byDate = indexDays(history);
  const sum = empty();
  const missing = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = addDays(end, -i);
    const v = pick(byDate.get(date), scope);
    if (v) addTo(sum, v);
    else missing.push(date);
  }
  return missing.length ? { missing } : { startDate: addDays(end, 1 - n), endDate: end, ...finish(sum) };
}

const pct = (now, base) => (base ? ((now - base) / base) * 100 : null);

/** 2 つの期間の差。分母が 0 か表示が無ければその欄は null（比較不能） */
export function compare(cur, prev) {
  if (cur.missing || prev.missing) return { comparable: false, missing: [...(prev.missing ?? []), ...(cur.missing ?? [])] };
  return {
    comparable: true,
    cur,
    prev,
    positionDelta: cur.position === null || prev.position === null ? null : cur.position - prev.position,
    clicksPct: pct(cur.clicks, prev.clicks),
    impressionsPct: pct(cur.impressions, prev.impressions),
    clicksDiff: cur.clicks - prev.clicks,
    impressionsDiff: cur.impressions - prev.impressions,
    ctrPct: cur.ctr === null ? null : pct(cur.ctr, prev.ctr),
  };
}

const compareAt = (byDate, scope, end, n) => compare(windowStats(byDate, scope, end, n), windowStats(byDate, scope, addDays(end, -n), n));
const dropped = (value, limit) => value !== null && value <= -limit;

/** 注意の条件に当たる理由（丸めずに比べる） */
export function noticeReasons(c, t) {
  if (!c.comparable) return [];
  const out = [];
  if (c.positionDelta !== null && c.positionDelta >= t.positionDrop) out.push('position');
  if (dropped(c.clicksPct, t.clicksDropPct)) out.push('clicks');
  if (dropped(c.impressionsPct, t.impressionsDropPct)) out.push('impressions');
  return out;
}

/** 要調査の条件（1 つの終端） */
export function investigateHit(c, t) {
  if (!c.comparable) return null;
  if (c.prev.impressions < t.minImpressions || c.cur.impressions < t.minImpressions || c.prev.clicks < t.minBaseClicks) return false;
  return c.positionDelta >= t.positionDrop && (dropped(c.clicksPct, t.dropPct) || dropped(c.impressionsPct, t.dropPct));
}

/** 1 つの確定日を終端にした全部の比較 */
export function evaluateEnd(history, end, config) {
  const byDate = indexDays(history);
  const n = config.windowDays;
  const at = (scope) => compareAt(byDate, scope, end, n);
  const all = at('all');
  const regular = at('regular');
  const flash = at('flash');
  const devices = Object.fromEntries(['mobile', 'desktop', 'tablet'].map((d) => [d, at(`device:${d}`)]));
  const names = new Set();
  for (let i = 0; i < n * 2; i++) for (const s of Object.keys(byDate.get(addDays(end, -i))?.segments ?? {})) names.add(s);
  const segments = Object.fromEntries([...names].sort().map((s) => [s, at(`segment:${s}`)]));
  const pastExam = at('past-exam');

  const notices = [];
  const allReasons = noticeReasons(all, config.notice);
  const regularReasons = noticeReasons(regular, config.notice);
  if (allReasons.length) notices.push({ kind: flash.comparable && !regularReasons.length ? 'flash-concentrated' : 'site', scope: 'all', reasons: allReasons, comparison: all });
  if (regularReasons.length) notices.push({ kind: 'regular', scope: 'regular', reasons: regularReasons, comparison: regular });
  const big = (c) => c.comparable && c.prev.impressions >= config.segment.minImpressions && c.prev.clicks >= config.segment.minBaseClicks;
  for (const [scope, c] of [...Object.entries(devices).map(([k, c]) => [`device:${k}`, c]), ['past-exam', pastExam], ...Object.entries(segments).map(([k, c]) => [`segment:${k}`, c])]) {
    if (!big(c)) continue;
    const reasons = noticeReasons(c, config.notice);
    if (reasons.length) notices.push({ kind: scope.startsWith('device:') ? 'device' : 'segment', scope, reasons, comparison: c });
  }
  for (const [scope, c] of [['all', all], ['regular', regular]]) {
    if (big(c) && dropped(c.clicksPct, config.trafficHalf.clicksDropPct) && c.positionDelta < config.trafficHalf.maxPositionDrop) notices.push({ kind: 'traffic-half', scope, reasons: ['clicks'], comparison: c });
    if (big(c) && c.positionDelta >= config.notice.positionDrop && !dropped(c.clicksPct, config.notice.clicksDropPct)) notices.push({ kind: 'position-only', scope, reasons: ['position'], comparison: c });
  }
  // 直前 28 日の週あたりの値（前の週も落ちているときの物差し）
  const base = windowStats(byDate, 'regular', addDays(end, -n), config.baselineDays);
  const dailyClicks = base.missing ? [] : Array.from({ length: config.baselineDays }, (_, i) => pick(byDate.get(addDays(end, -n - i)), 'regular').clicks);
  const baseline = base.missing ? null : { startDate: base.startDate, endDate: base.endDate, weeklyClicks: (base.clicks * n) / config.baselineDays, weeklyImpressions: (base.impressions * n) / config.baselineDays, position: base.position, medianDailyClicks: medianOrZero(dailyClicks) };
  return { end, comparable: all.comparable && regular.comparable, missing: [...new Set([...(all.missing ?? []), ...(regular.missing ?? [])])].sort(), all, regular, flash, devices, pastExam, segments, baseline, notices, hit: investigateHit(regular, config.investigate) };
}

/** 履歴にある範囲の全終端（日付順）。最初の 2 週は比較できないので飛ばす */
function endsOf(byDate, config) {
  const dates = [...byDate.keys()].sort();
  if (!dates.length) return [];
  const out = [];
  for (let d = addDays(dates[0], config.windowDays * 2 - 1); d <= dates.at(-1); d = addDays(d, 1)) out.push(d);
  return out;
}

/**
 * 通常の検索入口（速報以外）の案件を再生して作る。until を渡すとその確定日までで止める（過去の時点の再現）。
 * 発生: 異なる確定日で連続 consecutiveEnds 回。復旧: 発生前に固定した 7 日との差が recover の内に連続 consecutiveEnds 回。
 * 欠けて比べられない日は連続を進めも切りもしない（欠測だけで発生・解除しない）。
 */
export function replayIncidents(history, config, { until = null, decisions = [] } = {}) {
  const byDate = indexDays(history);
  const n = config.windowDays;
  const incidents = [];
  let hits = [];
  let calm = 0;
  let open = null;
  for (const end of endsOf(byDate, config)) {
    if (until && end > until) break;
    if (!open) {
      const c = compareAt(byDate, 'regular', end, n);
      const hit = investigateHit(c, config.investigate);
      if (hit === null) continue;
      if (!hit) { hits = []; continue; }
      hits.push(end);
      if (hits.length < config.investigate.consecutiveEnds) continue;
      const fixed = windowStats(byDate, 'regular', addDays(hits[0], -n), n);
      open = { id: `search-drop-${hits[0]}`, kind: 'search-drop', scope: 'regular', firstEnd: hits[0], openedEnd: end, lastEnd: end, status: 'open', fixed, opened: c, latest: c, worst: { end, positionDelta: c.positionDelta, clicksPct: c.clicksPct }, worsenedEnds: [], resolvedEnd: null, resolution: null };
      incidents.push(open);
      hits = [];
      calm = 0;
      continue;
    }
    const cur = windowStats(byDate, 'regular', end, n);
    const seasonal = decisions.find((d) => d.incidentId === open.id && d.close && d.decidedForEnd <= end);
    if (seasonal) {
      Object.assign(open, { status: 'closed', resolvedEnd: end, resolution: `人の裁定: ${seasonal.reason}` });
      open = null;
      continue;
    }
    if (cur.missing) continue;
    const vs = compare(cur, open.fixed);
    open.lastEnd = end;
    open.latest = vs;
    const worse = vs.positionDelta >= open.worst.positionDelta + config.worsen.positionStep || vs.clicksPct <= open.worst.clicksPct - config.worsen.clicksPctStep;
    if (worse) {
      open.worst = { end, positionDelta: Math.max(vs.positionDelta, open.worst.positionDelta), clicksPct: Math.min(vs.clicksPct, open.worst.clicksPct) };
      open.worsenedEnds.push(end);
    }
    const ok = vs.positionDelta <= config.recover.positionDrop && vs.clicksPct >= -config.recover.clicksDropPct;
    calm = ok ? calm + 1 : 0;
    if (calm >= config.recover.consecutiveEnds) {
      Object.assign(open, { status: 'recovered', resolvedEnd: end, resolution: '固定した基準の範囲に戻った' });
      open = null;
    }
  }
  return incidents.map((i) => ({ ...i, decision: decisions.filter((d) => d.incidentId === i.id).at(-1) ?? null }));
}

/** 案件の変化（通知するもの）。before / after は replayIncidents の結果 */
export function incidentChanges(before, after) {
  const prev = new Map(before.map((i) => [i.id, i]));
  const out = [];
  for (const i of after) {
    const p = prev.get(i.id);
    if (!p) out.push({ type: i.status === 'open' ? 'opened' : 'opened-and-closed', incident: i });
    else if (p.status === 'open' && i.status !== 'open') out.push({ type: 'closed', incident: i });
    else if (i.status === 'open' && i.worsenedEnds.length > p.worsenedEnds.length) out.push({ type: 'worsened', incident: i });
  }
  return out;
}

/** 日別の履歴の欠け・古さ。now は判定の時刻 */
export function assessData({ gsc, ga4 }, config, now = new Date()) {
  const d = config.data;
  const issues = [];
  const range = (end) => Array.from({ length: d.checkDays }, (_, i) => addDays(end, i - d.checkDays + 1));
  const check = (label, history, expectedEnd) => {
    const dates = new Set((history?.days ?? []).map((x) => x.date));
    const last = [...dates].sort().at(-1) ?? null;
    if (!last) { issues.push({ source: label, kind: 'empty', detail: '記録が 0 日' }); return { last, missing: [], expectedEnd }; }
    const missing = range(expectedEnd > last ? expectedEnd : last).filter((x) => !dates.has(x) && x >= config.historyStart);
    if (missing.length) issues.push({ source: label, kind: 'missing', detail: `欠け ${missing.join('・')}` });
    const hours = history.fetchedAt ? (now.getTime() - Date.parse(history.fetchedAt)) / 3_600_000 : Infinity;
    if (hours > d.fetchOverdueHours) issues.push({ source: label, kind: 'overdue', detail: `最後の取得から ${Number.isFinite(hours) ? Math.floor(hours) : '—'} 時間（日次の取得が続けて動いていない）` });
    return { last, missing, expectedEnd };
  };
  return {
    gsc: check('GSC', gsc, addDays(calendarDate(now), -d.gscLagDays)),
    ga4: check('GA4', ga4, addDays(todayJst(now), -d.ga4LagDays)),
    issues,
  };
}

/** GA4 の計測の止まり（訪問はあるのにイベントだけ消えた）。暫定の日は使わない */
export function stoppedEvents(ga4, config, now = new Date()) {
  const { days: n, minBaseEvents, minSessionShare } = config.eventStop;
  const end = addDays(todayJst(now), -config.data.ga4LagDays);
  const byDate = new Map((ga4?.days ?? []).map((d) => [d.date, d]));
  const take = (from, len) => Array.from({ length: len }, (_, i) => byDate.get(addDays(from, -i)));
  const cur = take(end, n);
  const base = take(addDays(end, -n), config.windowDays);
  if ([...cur, ...base].some((d) => !d)) return [];
  const mean = (list, f) => list.reduce((a, d) => a + f(d), 0) / list.length;
  if (mean(cur, (d) => d.sessions) < mean(base, (d) => d.sessions) * minSessionShare) return [];
  return Object.entries(config.events)
    .filter(([, e]) => e.since <= base.at(-1).date)
    .filter(([name]) => base.reduce((a, d) => a + (d.events[name] ?? 0), 0) >= minBaseEvents && cur.every((d) => !(d.events[name] > 0)))
    .map(([name, e]) => ({ name, label: e.label, end }));
}

/**
 * 同じ検索語・同じ URL の 2 週の組。rows は GSC の page×query（見出しを畳んだ後）。検索語そのものは返さない（件数とページだけ）。
 * 共通の組だけの順位差なので、匿名化された検索語を含む全体の下落の内訳とは読めない。
 */
export function comparePairs(prevRows, curRows, { minImpressions, minPageImpressions = 0, exclude = new Set(), ctr, pathOf }) {
  const key = (r) => JSON.stringify([pathOf(r.keys[0]), r.keys[1]]);
  const use = (rows) => new Map(rows.filter((r) => !exclude.has(pathOf(r.keys[0]))).map((r) => [key(r), r]));
  const prev = use(prevRows);
  const cur = use(curRows);
  const total = (m) => [...m.values()].reduce((a, r) => a + r.impressions, 0);
  const common = [...prev.keys()].filter((k) => cur.has(k) && prev.get(k).impressions >= minImpressions && cur.get(k).impressions >= minImpressions);
  const weighted = (weights) => {
    let w = 0;
    let s = 0;
    for (const k of common) {
      const i = weights.get(k).impressions;
      w += i;
      s += i * (cur.get(k).position - prev.get(k).position);
    }
    return w ? s / w : null;
  };
  const covered = (m) => (total(m) ? common.reduce((a, k) => a + m.get(k).impressions, 0) / total(m) : null);
  const worst = new Map();
  const ctrDrops = [];
  for (const k of common) {
    const a = prev.get(k);
    const b = cur.get(k);
    const page = pathOf(a.keys[0]);
    const g = worst.get(page) ?? { page, pairs: 0, impressions: 0, sum: 0 };
    g.pairs += 1;
    g.impressions += a.impressions;
    g.sum += a.impressions * (b.position - a.position);
    worst.set(page, g);
    const pa = (a.clicks / a.impressions) * 100;
    const pb = (b.clicks / b.impressions) * 100;
    if (a.impressions >= ctr.minImpressions && b.impressions >= ctr.minImpressions && Math.abs(b.position - a.position) <= ctr.maxPositionShift && pa - pb >= ctr.pointDrop && pb <= pa * (1 - ctr.relativeDropPct / 100)) ctrDrops.push({ page, prevCtr: pa, curCtr: pb, impressions: b.impressions, position: b.position });
  }
  const top10 = (r) => r && r.position <= 10;
  return {
    common: common.length,
    prevWeightedDelta: weighted(prev),
    curWeightedDelta: weighted(cur),
    prevCoverage: covered(prev),
    curCoverage: covered(cur),
    leftTop10: common.filter((k) => top10(prev.get(k)) && !top10(cur.get(k))).length,
    enteredTop10: common.filter((k) => !top10(prev.get(k)) && top10(cur.get(k))).length,
    lost: [...prev.keys()].filter((k) => !cur.has(k)).length,
    added: [...cur.keys()].filter((k) => !prev.has(k)).length,
    worstPages: [...worst.values()].map((g) => ({ page: g.page, pairs: g.pairs, impressions: g.impressions, positionDelta: g.sum / g.impressions })).filter((g) => g.positionDelta >= 1 && g.impressions >= minPageImpressions).sort((a, b) => b.positionDelta * b.impressions - a.positionDelta * a.impressions).slice(0, 10),
    ctrDrops: ctrDrops.sort((a, b) => b.impressions - a.impressions),
  };
}

/** GA4 の 1 週の合計（検索元別）。欠けた日があれば null */
export function ga4Week(ga4, end, n = 7) {
  const byDate = new Map((ga4?.days ?? []).map((d) => [d.date, d]));
  const days = Array.from({ length: n }, (_, i) => byDate.get(addDays(end, -i)));
  if (days.some((d) => !d)) return null;
  const out = { startDate: addDays(end, 1 - n), endDate: end, sessions: 0, events: {}, organic: {} };
  for (const d of days) {
    out.sessions += d.sessions;
    for (const [k, v] of Object.entries(d.events)) out.events[k] = (out.events[k] ?? 0) + v;
    for (const [s, o] of Object.entries(d.organic)) {
      const t = (out.organic[s] ??= { sessions: 0, answerReveals: 0, nextNav: 0, noteClicks: 0 });
      for (const k of Object.keys(t)) t[k] += o[k] ?? 0;
    }
  }
  return out;
}

/** 日次・週次・月次・管理画面が同じものを読むための 1 回の判定。end を渡すとその確定日の時点で判定する */
export function judge({ gsc, ga4, decisions }, config, { end = null, now = new Date() } = {}) {
  const last = [...(gsc?.days ?? [])].map((d) => d.date).sort().at(-1) ?? null;
  const at = end ?? last;
  const data = assessData({ gsc, ga4 }, config, now);
  const evaluation = at ? evaluateEnd(gsc, at, config) : null;
  const incidents = replayIncidents(gsc, config, { until: at, decisions: decisions?.decisions ?? [] });
  const open = incidents.filter((i) => i.status === 'open');
  const stopped = stoppedEvents(ga4, config, now);
  const pairs = (gsc?.pairs ?? []).filter((p) => p.end === at).at(-1) ?? null;
  const broken = !evaluation || !evaluation.comparable;
  return {
    id: at ? `search-${at}` : null,
    end: at,
    state: open.length || stopped.length ? 'attention' : broken ? 'unknown' : evaluation.notices.length ? 'notice' : 'ok',
    broken,
    data,
    evaluation,
    pairs,
    incidents,
    open,
    stopped,
  };
}

const signed = (v, digits, unit = '') => (v === null || v === undefined ? '比較不能' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}${unit}`);
/** 比較 1 つを 1 行の日本語にする（週次・通知・画面の共通の書き方） */
export function describeComparison(c) {
  if (!c.comparable) return `比較できない（欠け ${c.missing.length} 日: ${c.missing.slice(0, 5).join('・')}）`;
  return `${c.cur.startDate.slice(5)}〜${c.cur.endDate.slice(5)} 対 ${c.prev.startDate.slice(5)}〜${c.prev.endDate.slice(5)}: 順位 ${c.prev.position?.toFixed(2) ?? '—'}→${c.cur.position?.toFixed(2) ?? '—'}（${signed(c.positionDelta, 2)}）・クリック ${c.prev.clicks}→${c.cur.clicks}（${signed(c.clicksPct, 1, '%')}）・表示 ${c.prev.impressions}→${c.cur.impressions}（${signed(c.impressionsPct, 1, '%')}）`;
}

export const NOTICE_LABELS = {
  site: 'サイト全体の変動',
  'flash-concentrated': '速報に集中した変動（季節の候補）',
  regular: '速報以外の変動',
  device: '端末の変動',
  segment: '入口の変動',
  'traffic-half': '順位は動かずクリックが半減',
  'position-only': 'クリックは保ったまま順位だけ後退',
};
export function scopeLabel(scope) {
  const [kind, name] = scope.split(/:(.*)/s);
  if (kind === 'device') return { mobile: 'スマホ', desktop: 'PC', tablet: 'タブレット' }[name] ?? name;
  if (kind === 'segment') return SEGMENT_LABELS[name] ?? name.replace(/^exam\//, '');
  return { all: 'サイト全体', regular: '速報以外', flash: '速報', 'past-exam': '過去問' }[kind] ?? scope;
}

/** 人が読む要約（Markdown）。検索語は出さない */
export function renderJudgement(j, labelOf = scopeLabel) {
  const out = [];
  out.push(`判定 ${j.id ?? '—'}: ${{ ok: '正常', notice: '注意', attention: '要調査', unknown: '判定できない' }[j.state]}`);
  out.push(`データ: GSC 最終 ${j.data.gsc.last ?? '—'} / GA4 最終 ${j.data.ga4.last ?? '—'}${j.data.issues.length ? '' : '・欠けなし'}`);
  for (const i of j.data.issues) out.push(`- データの異常 [${i.source}] ${i.detail}`);
  if (j.evaluation) {
    out.push(`- サイト全体　${describeComparison(j.evaluation.all)}`);
    out.push(`- 速報以外　${describeComparison(j.evaluation.regular)}`);
    for (const [k, c] of Object.entries(j.evaluation.devices)) if (k !== 'tablet') out.push(`- ${scopeLabel(`device:${k}`)}　${describeComparison(c)}`);
    const b = j.evaluation.baseline;
    out.push(b ? `- 速報以外の直前 28 日　週あたり ${Math.round(b.weeklyClicks)} クリック・${Math.round(b.weeklyImpressions)} 表示・${b.position.toFixed(2)} 位（1 日の中央値 ${b.medianDailyClicks} クリック）` : '- 速報以外の直前 28 日　欠けがあり比較できない');
    for (const n of j.evaluation.notices) out.push(`- 注意: ${NOTICE_LABELS[n.kind]}［${labelOf(n.scope)}］ ${describeComparison(n.comparison)}`);
  }
  if (j.pairs) out.push(`- 同じ検索語・同じ URL ${j.pairs.common} 組（速報以外）: 基準週の重みで ${signed(j.pairs.prevWeightedDelta, 2)} 位・直近の重みで ${signed(j.pairs.curWeightedDelta, 2)} 位。表示の ${((j.pairs.prevCoverage ?? 0) * 100).toFixed(0)}% → ${((j.pairs.curCoverage ?? 0) * 100).toFixed(0)}% を占める。クリック率だけ下がった組 ${j.pairs.ctrDrops.length}`);
  for (const s of j.stopped) out.push(`- 要調査: ${s.label}（${s.name}）が ${s.end} まで連続で 0。訪問は続いているので計測の止まりを疑う`);
  for (const i of j.incidents.filter((x) => x.status === 'open')) {
    out.push(`- 要調査 ${i.id}（${i.openedEnd} に発生・継続中）: 発生前の ${i.fixed.startDate.slice(5)}〜${i.fixed.endDate.slice(5)} と比べ ${describeComparison(i.latest)}`);
    out.push(`  最も悪いとき 順位 ${signed(i.worst.positionDelta, 2)}・クリック ${signed(i.worst.clicksPct, 1, '%')}。${i.decision ? `担当 ${i.decision.owner}・次の行動 ${i.decision.action}・再判定 ${i.decision.nextCheckDate}${i.decision.backlog ? `・${i.decision.backlog}` : ''}` : '担当と次の行動が未記入'}`);
  }
  return out.join('\n');
}
