/**
 * youtube-week-results.mjs — 週次レビューの節「YouTube の成績と判断」の唯一の書き方と、判断が埋まっているかの検査（純関数。記録を読むのは呼び出し側）。
 *
 * なぜ: 再生・視聴時間・流入元は CI が毎週金曜に記録していたのに、週次レビューには公開本数しか載らず、数字を読んだ判断がどこにも残らなかった（2026-12-27）。
 * 記録は 28 日窓なので、前週比は「7 日ずらした窓どうしの差」（重なり 21 日）で、その週 7 日間だけの増減ではない。
 * 区分は資格ごとの通常動画と、Shorts の合計。制作の型は今 1 種類しか公開しておらず比べられない。
 * 保管中の動画（完成済みで、運営者が出すと決めていないもの）も同じ節に並べ、出す候補を毎週選ぶ（2026-12-27・運営者の決定。公開日を先に決めて自動で出すのをやめた）。
 * 視聴が基準に届かない区分は「判断できない」と出し、判断を求めない。API の空行は「値なし」と数え、0 回にしない。
 */
import { addDays } from './review-week.mjs';
import { RETENTION_MIN_VIEWS } from './youtube-retention-scenes.mjs';

export const YOUTUBE_SECTION = 'YouTube の成績と判断';
/** 判断を求める最低の再生（28 日窓・区分の合計）。維持率曲線を読む基準と同じ */
const MIN_VIEWS = RETENTION_MIN_VIEWS;
const SHORTS = 'shorts';
const MOVER_MIN = 10;
const MOVER_ROWS = 5;

/** 判断の行。直す・やめるは行き先（カードか実験）まで要る。やめる＝新しく作るのをやめる（公開済みの動画は残す） */
const VERDICT = /^(続ける|直す|やめる)[ \t]*[—:：-][ \t]*(\S.*)$/;
/** 保管中の動画の行。推す＝今週出す候補として運営者へ示す（決めるのは運営者） */
const STOCK_VERDICT = /^(推す|保管)[ \t]*[—:：-][ \t]*(\S.*)$/;
const ROUTE = /→ 振り分け[:：][ \t]*(?:DN-\d{4}|EXP-\d{3})/;

const int = (v) => (v == null ? '—' : Math.round(v).toLocaleString('ja-JP'));
const clock = (sec) => (sec == null ? '—' : `${Math.floor(Math.round(sec) / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`);
const signed = (v) => `${v > 0 ? '+' : ''}${v.toLocaleString('ja-JP')}`;
const unitKey = (video) => (video.kind === 'short' ? SHORTS : video.publicationId.split('/')[0]);

function totals(videos) {
  const measured = videos.filter((v) => v.state === 'measured');
  const views = measured.reduce((n, v) => n + v.views, 0);
  const watchSec = measured.reduce((n, v) => n + v.views * v.averageViewDurationSec, 0);
  return {
    videos: videos.length, noData: videos.length - measured.length,
    views: measured.length ? views : null,
    watchHours: measured.length ? watchSec / 3600 : null,
    averageSec: views ? watchSec / views : null,
    searchViews: measured.length ? measured.reduce((n, v) => n + (v.trafficSources.find((t) => t.type === 'YT_SEARCH')?.views ?? 0), 0) : null,
  };
}

/** 区分ごとの集計（資格ごとの通常動画 → Shorts の順。並びは呼び手の rank） */
export function youtubeUnits(record, rank = () => 0) {
  const groups = Map.groupBy(record.videos, unitKey);
  return [...groups].map(([key, videos]) => ({ key, ...totals(videos) }))
    .sort((a, b) => (a.key === SHORTS) - (b.key === SHORTS) || rank(a.key) - rank(b.key) || a.key.localeCompare(b.key));
}

const judged = (unit) => (unit.views ?? 0) >= MIN_VIEWS;

/** 記録の日付から、この週の記録（週の中で最新）と、その 7 日前（±2 日で最も近いもの）を選ぶ。無ければ null */
export function pickYoutubeWeek(dates, period) {
  const current = dates.filter((d) => d >= period.startDate && d <= period.endDate).sort().at(-1) ?? null;
  if (!current) return { current: null, previous: null };
  const previous = [0, -1, 1, -2, 2].map((n) => addDays(current, -7 + n)).find((d) => dates.includes(d)) ?? null;
  return { current, previous };
}

/** 保管中の動画の判断材料。次の試験までの週数・期限・棚の向く時期は並べるだけで、出す順は決めない */
export function stockCandidates({ publications, entries, slots = [], calendar, today }) {
  return publications.filter((p) => p.stocked).map((p) => {
    const next = Object.values(calendar.exams[p.exam]?.events ?? {}).filter((e) => e.kind === 'exam' && e.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
    const entry = entries.find((e) => e.publicationId === p.id && e.action !== 'reuse');
    const window = slots.find((s) => s.id === entry?.slot)?.window ?? null;
    return {
      pack: `${p.exam}/${p.work}`, exam: p.exam, title: p.title, deadline: entry?.deadline ?? null, season: window ? `${window.from}〜${window.to}` : null,
      next: next ? { label: next.label, date: next.date, weeks: Math.floor((Date.parse(next.date) - Date.parse(today)) / (7 * 86_400_000)) } : null,
    };
  }).sort((a, b) => (a.next?.date ?? '9999').localeCompare(b.next?.date ?? '9999') || a.pack.localeCompare(b.pack));
}

function stockLines(stock, record, labelOf) {
  if (!stock) return ['- 保管中の動画: 未取得（台帳を読めない）', ''];
  const views = record ? new Map(youtubeUnits(record).map((u) => [u.key, u.views])) : null;
  return [
    `保管中の動画 ${stock.length} 本（今週出す候補を選ぶ。推す・保管 — 理由。出すと決めるのは運営者）:`,
    ...stock.map((s) => `- 候補［${s.pack}］${s.title}（${labelOf(s.exam)}・${s.next ? `${s.next.label} ${s.next.date} まで ${s.next.weeks} 週` : 'これからの試験日が台帳に無い'}・期限 ${s.deadline ?? 'なし'}・向く時期 ${s.season ?? 'なし'}・同じ資格の通常動画の再生 ${int(views?.get(s.exam))} 回）: `), '',
  ];
}

function row(label, cur, prev) {
  const cell = (key, f = int) => `${prev === undefined ? '—' : f(prev?.[key])}→${f(cur[key])}`;
  return `| ${label} | ${cell('videos')} | ${cell('views')} | ${cell('watchHours', (v) => (v == null ? '—' : v.toFixed(1)))} | ${cell('averageSec', clock)} | ${cell('searchViews')} |`;
}

/**
 * 節（見出しから）。
 * @param {{ date: string, record: any } | null} current この週の記録（pickYoutubeWeek）
 * @param {{ date: string, record: any } | null} previous 7 日前の記録
 * @param {{ latestDate?: string | null, stock?: ReturnType<typeof stockCandidates> | null, labelOf?: (exam: string) => string, rank?: (exam: string) => number, titleOf?: (publicationId: string) => string | null }} [ctx]
 */
export function renderYoutubeResultsSection(current, previous, { latestDate = null, stock = null, labelOf = (x) => x, rank, titleOf = () => null } = {}) {
  const head = [`## ${YOUTUBE_SECTION}`, ''];
  if (!current) return [...head, `- 未取得: この週の記録が無い（最新は ${latestDate ?? 'なし'}。金曜の fetch-metrics の YouTube の段を確認）`, '- 未取得の行き先: ', '', ...stockLines(stock, null, labelOf)];
  const label = (key) => (key === SHORTS ? 'Shorts（全資格）' : `${labelOf(key)}・通常動画`);
  const units = youtubeUnits(current.record, rank);
  const before = previous ? new Map(youtubeUnits(previous.record).map((u) => [u.key, u])) : null;
  const long = (r) => totals(r.videos.filter((v) => v.kind !== 'short'));
  // 前の窓の記録はあるがその区分がまだ無い（公開前）なら「—」
  const prevOf = (key) => before?.get(key);
  const w = current.record.period, p = previous?.record.period;
  const out = [
    ...head,
    `計測 youtube-${current.date}（${w.startDate}〜${w.endDate} の 28 日${p ? `。比べる窓は ${p.startDate}〜${p.endDate}` : '。7 日前の記録が無く、前との比較は未取得'}）。窓は重なるので、差はこの週 7 日間だけの増減ではない。`, '',
    '| 区分 | 公開中の本数 | 再生 | 視聴時間（時間・推計） | 平均視聴（分:秒） | YouTube 検索からの再生 |', '|---|--:|--:|--:|--:|--:|',
    row('通常動画の合計', long(current.record), previous ? long(previous.record) : undefined),
    ...units.map((u) => row(label(u.key), u, prevOf(u.key))), '',
  ];
  const noData = units.reduce((n, u) => n + u.noData, 0);
  if (noData) out.push(`- 値なし（API に行が無い）${noData} 本。0 回とは読まない`);

  if (previous) {
    const old = new Map(previous.record.videos.map((v) => [v.videoId, v]));
    const movers = current.record.videos.filter((v) => v.kind !== 'short' && v.views != null && old.get(v.videoId)?.views != null)
      .map((v) => ({ v, delta: v.views - old.get(v.videoId).views })).filter((m) => Math.abs(m.delta) >= MOVER_MIN)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    out.push(`再生が ${MOVER_MIN} 回以上動いた通常動画 ${movers.length} 本${movers.length > MOVER_ROWS ? `（上位 ${MOVER_ROWS} 本）` : ''}:`);
    for (const { v, delta } of movers.slice(0, MOVER_ROWS)) out.push(`- ${titleOf(v.publicationId) ?? v.packId}（${v.videoId}）: ${int(v.views - delta)}→${int(v.views)}（${signed(delta)}）・平均視聴 ${clock(v.averageViewDurationSec)}（${Math.round(v.averageViewPercentage)}%）`);
    out.push('');
  }
  const readable = current.record.videos.filter((v) => v.kind !== 'short' && (v.views ?? 0) >= MIN_VIEWS && v.retention?.state === 'measured').length;
  out.push(`場面ごとの離脱を読める通常動画は ${readable} 本（npm run youtube-retention-summary）。表示回数とクリック率は記録に無い（YouTube Studio で読む）。`, '');

  const due = units.filter(judged), skip = units.filter((u) => !judged(u));
  out.push(`判断（続ける・直す・やめる — 理由。${due.length} 件）:`);
  for (const u of due) out.push(`- 判断［${u.key}］${label(u.key)}: `);
  if (skip.length) out.push(`- 判断できない（28 日の再生が ${MIN_VIEWS} 回未満）: ${skip.map((u) => `${label(u.key)} ${u.views == null ? '値なし' : `${int(u.views)} 回`}`).join(' / ')}`);
  out.push('', ...stockLines(stock, current.record, labelOf));
  return out;
}

/** 保管中の動画の欄。本数の行と候補の行の数を照らし、行を消しても通さない。過去の状態は台帳に残らないので、数は節に書いたものを使う */
function stockGaps(text) {
  const count = /^保管中の動画 (\d+) 本/m.exec(text)?.[1];
  if (count === undefined) return ['保管中の動画の欄（保管中の動画 N 本。未取得なら台帳を直して下書きを作り直す）'];
  const lines = text.split('\n').map((l) => /^- 候補［([^］]+)］(.*)$/.exec(l)).filter(Boolean);
  const out = lines.length === Number(count) ? [] : [`保管中の動画の行（${count} 本のうち ${lines.length} 行）`];
  for (const [, pack, rest] of lines) if (!STOCK_VERDICT.test(rest.replace(/^.*?・同じ資格の通常動画の再生 \S+ 回）[:：]/, '').trim())) out.push(`保管中の動画 ${pack}（推す・保管 — 理由）`);
  return out;
}

/**
 * 週次レポートの節の検査。足りないものの一覧を返す（空なら完了）。
 * 判断の要る区分は、節に書いた計測の日付の記録から数え直す（行を消しても通らない）。
 * @param {string | null} report
 * @param {{ dates: string[], recordOf: (date: string) => any, period: { startDate: string, endDate: string } }} ctx
 */
export function youtubeSectionGaps(report, { dates, recordOf, period }) {
  const text = String(report ?? '').split(/^(?=## )/m).find((s) => s.split('\n', 1)[0].trim() === `## ${YOUTUBE_SECTION}`);
  if (!text) return [`レポートの「## ${YOUTUBE_SECTION}」節`];
  const { current } = pickYoutubeWeek(dates, period);
  if (!current) return [...(/^- 未取得の行き先[:：][ \t]*\S/m.test(text) ? [] : ['YouTube の計測の「未取得の行き先」（DN・#Issue・定常のどれか）']), ...stockGaps(text)];
  const date = /計測 youtube-(\d{4}-\d{2}-\d{2})/.exec(text)?.[1];
  if (!date) return ['YouTube の計測の日付（計測 youtube-日付）'];
  if (date < period.startDate || date > period.endDate) return [`YouTube の計測の対象の週（${date} は ${period.startDate}〜${period.endDate} の外）`];
  const record = recordOf(date);
  if (!record) return [`YouTube の計測 ${date} の記録を読めない`];
  const out = stockGaps(text);
  for (const u of youtubeUnits(record).filter(judged)) {
    const line = text.split('\n').find((l) => l.startsWith(`- 判断［${u.key}］`));
    const verdict = VERDICT.exec(line?.replace(/^- 判断［[^］]*］[^:：]*[:：]/, '').trim() ?? '');
    if (!verdict) out.push(`YouTube の判断 ${u.key}（続ける・直す・やめる — 理由）`);
    else if (verdict[1] !== '続ける' && !ROUTE.test(line)) out.push(`YouTube の判断 ${u.key} の行き先（→ 振り分け: DN-#### か EXP-###）`);
  }
  return out;
}
