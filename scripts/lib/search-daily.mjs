/**
 * search-daily.mjs — 検索の日別の履歴（gsc.daily・ga4.daily）の組み立てと併合（依存ゼロ・純関数）。
 * 取得は scripts/fetch/fetch-search-daily.mjs、判定は search-monitor.mjs。
 *
 * ページ別は日付ごとに見出しリンク（#…）を畳んでから区分へ足す（日をまたいで最大の行を選ばない・gsc-fragment-fold）。
 * 検索語は保存しない。取得できた日だけを置き換え、取れなかった日は直前の値を残す。
 */
import { foldFragmentRows } from './gsc-fragment-fold.mjs';
import { addDays } from './gsc-date-range.mjs';
import { isPastExam, segmentOf } from './search-monitor.mjs';

/** 当日ページの対応表（config.exam-day-pages）から、速報として分ける公開パスの一覧を作る */
export function flashPathsOf(examDayPages) {
  const out = new Set();
  for (const e of examDayPages?.entries ?? []) {
    const m = /^([^/]+)\/guide-(r\d{2}-(?:[a-z0-9-]+-)?answers)$/.exec(e.page ?? '');
    if (m) out.add(`/exam/${m[1]}/guide/${m[2]}`);
  }
  return [...out].sort();
}

const round = (v) => Math.round(v * 1000) / 1000;
const slim = (r) => ({ clicks: r.clicks, impressions: r.impressions, positionSum: round(r.position * r.impressions) });
const addTo = (acc, r) => ({ clicks: (acc?.clicks ?? 0) + r.clicks, impressions: (acc?.impressions ?? 0) + r.impressions, positionSum: round((acc?.positionSum ?? 0) + r.position * r.impressions) });
const sortKeys = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

/** GSC の 3 つの応答（日付・日付×端末・日付×ページ）→ 日別の記録。全体の行が無い日は作らない（0 にしない） */
export function buildGscDays({ property, devices, pages }, { flashPaths, pathOf, fetchedAt }) {
  const group = (rows) => {
    const m = new Map();
    for (const r of rows) m.set(r.keys[0], [...(m.get(r.keys[0]) ?? []), { ...r, keys: r.keys.slice(1) }]);
    return m;
  };
  const byDevice = group(devices);
  const byPage = group(pages);
  const flashSet = new Set(flashPaths);
  return property.map((total) => {
    const date = total.keys[0];
    const pageRows = byPage.get(date) ?? [];
    if (total.impressions > 0 && !pageRows.length) throw new Error(`${date}: 全体に ${total.impressions} 表示があるのにページ別が 0 行（途中で失敗した取得は保存しない）`);
    const flash = Object.fromEntries(flashPaths.map((p) => [p, { clicks: 0, impressions: 0, positionSum: 0 }]));
    const segments = {};
    let pastExam = null;
    // 見出しだけを畳む。旧 URL → 正規 URL は別々の表示なので、畳んだ後に足す
    for (const r of foldFragmentRows(pageRows)) {
      const path = pathOf(r.keys[0]);
      if (flashSet.has(path)) { flash[path] = addTo(flash[path], r); continue; }
      const s = segmentOf(path);
      segments[s] = addTo(segments[s], r);
      if (isPastExam(path)) pastExam = addTo(pastExam, r);
    }
    return { date, fetchedAt, property: slim(total), devices: sortKeys(Object.fromEntries((byDevice.get(date) ?? []).map((r) => [r.keys[0].toLowerCase(), slim(r)]))), flash, segments: sortKeys(segments), pastExam: pastExam ?? { clicks: 0, impressions: 0, positionSum: 0 } };
  });
}

const ymd = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const cells = (row) => [...row.dimensionValues.map((v) => v.value), ...row.metricValues.map((v) => Number(v.value))];

/** GA4 の 2 つの応答（日付×参照元×チャネルの訪問・日付×イベント×参照元×チャネルの回数）→ 日別の記録 */
export function buildGa4Days({ sessions, events }, { eventNames, organicSources, fetchedAt }) {
  const days = new Map();
  const organicKey = { answer_reveal: 'answerReveals', internal_nav_click: 'nextNav', note_cta_click: 'noteClicks' };
  const organicOf = (day, source, channel) => (channel === 'Organic Search' ? (day.organic[organicSources.includes(source) ? source : 'other'] ??= { sessions: 0, answerReveals: 0, nextNav: 0, noteClicks: 0 }) : null);
  for (const row of sessions) {
    const [d, source, channel, n] = cells(row);
    const date = ymd(d);
    if (!days.has(date)) days.set(date, { date, fetchedAt, sessions: 0, organic: Object.fromEntries(organicSources.map((s) => [s, { sessions: 0, answerReveals: 0, nextNav: 0, noteClicks: 0 }])), events: Object.fromEntries(eventNames.map((e) => [e, 0])) });
    const day = days.get(date);
    day.sessions += n;
    const o = organicOf(day, source, channel);
    if (o) o.sessions += n;
  }
  for (const row of events) {
    const [d, name, source, channel, n] = cells(row);
    const day = days.get(ymd(d));
    if (!day) continue; // 訪問の応答に無い日は、訪問の方が欠けている。イベントだけで日を作らない
    day.events[name] = (day.events[name] ?? 0) + n;
    const o = organicOf(day, source, channel);
    if (o && organicKey[name]) o[organicKey[name]] += n;
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** 取り直す範囲。欠けた日と直近 overlap 日を含む最小の連続範囲。stale は中身の作り直しが要る日の判定 */
export function refetchRange(history, { start, end, overlapDays, stale = () => false }) {
  const byDate = new Map((history?.days ?? []).map((d) => [d.date, d]));
  let from = addDays(end, 1 - overlapDays);
  for (let d = start; d < from; d = addDays(d, 1)) if (!byDate.has(d) || stale(byDate.get(d))) { from = d; break; }
  return { startDate: from < start ? start : from, endDate: end };
}

const body = ({ fetchedAt: _at, ...rest }) => JSON.stringify(rest);

/** 取得した日を履歴に合わせる。中身が同じ日は元の取得時刻のまま。{ days, added, changed, unchanged } */
export function mergeDays(history, incoming) {
  const byDate = new Map((history?.days ?? []).map((d) => [d.date, d]));
  const added = [];
  const changed = [];
  let unchanged = 0;
  for (const d of incoming) {
    const cur = byDate.get(d.date);
    if (!cur) added.push(d.date);
    else if (body(cur) === body(d)) { unchanged += 1; continue; }
    else changed.push(d.date);
    byDate.set(d.date, d);
  }
  return { days: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)), added, changed, unchanged };
}
