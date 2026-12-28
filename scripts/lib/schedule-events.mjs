/**
 * schedule-events.mjs — スケジュール集約アダプタ（読み取り専用）
 * ---------------------------------------------------------------------------
 * なぜ要るか:
 *   バックログに配信表が prose 化したカードが多数あり、日付データは 7 系統・15+ スキーマに
 *   散在している。YouTube 予約が 68 日停止・187 件超過に誰も気づかなかった（DN-0131）のは
 *   横断で見る場所が無いため。
 *
 * 何をするか / しないか:
 *   各ソースを共通の ScheduleEvent 形へ**読み取り専用で写像する**だけ。スキーマ統一はせず、
 *   日付の真実源を新たに増やさない（各ソースの原本がそのまま真実源であり続ける）。
 *   書き込み・カレンダー操作・予約変更はここに一切実装しない。
 *
 * 読むソース（6 系統・sourceId。実際の読み取りは collectScheduleEvents が行う）:
 *   - exam-calendar   … config/exam-calendar.json（試験日）
 *   - x-campaign      … content/sns/x/campaigns/*.json（X 計画枠）
 *   - x-status        … コンテンツ台帳 content/registry/publications/x/（X 実予約・実投稿。loadXPosts 経由）
 *   - ig-status       … content/sns/instagram/**\/status.json（IG 実予約・実投稿）
 *   - youtube-schedule… コンテンツ台帳（content/registry・kind legacy-short の旧 Shorts の公開。youtube-schedule.json は凍結した旧台帳）
 *   - backlog         … .claude/todo/backlog.md の `[期日:]`（タスク期日）
 *
 * 不採用ソース（触らない・読み込まない。理由を明記する）:
 *   - 旧 content/sns/schedule（json）… 2026-05 世代の古い計画・実績系（DN-0610 で削除済み）。ig-status/x-status と
 *     重複しており真実源が二重化していた。
 *   - .github/workflows の cron 定義 … 「いつ実行されるか」であって「いつ何が公開されるか」の
 *     予定表ではない。集約対象のドメインが異なる。
 *
 * パーサ二重実装禁止（CLAUDE.md §7・.claude/rules/code.md）: backlog のパースは
 * scripts/lib/backlog-lib.mjs の parseBacklog を呼ぶ。ここでは taskDue の写像だけ行う。
 *
 * 検査ゼロを PASS と呼ばない（§9）: 各ソースは独立の try/catch で読み、失敗したソースは
 * `SourceReport.ok = false` + errors で報告する（0 件と「読めていない」を混同しない）。
 *
 * 本ファイルの mapper 群・表示補助は fs I/O を一切行わない純関数（テスト容易性）。
 * fs を伴う読み取りは末尾の collectScheduleEvents 系（read*）に閉じ込める。
 * ---------------------------------------------------------------------------
 */
import { activeIds } from './qualification-registry.mjs';
import { mapRevenueCalendar } from './revenue-calendar.mjs';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { jstDayTime, todayJst } from './jst-date.mjs';
import { parseBacklog } from './backlog-lib.mjs';
import { datasetDir, datasetPath } from './datasets.mjs';
import { listFiles } from './fs-walk.mjs';
import { firstLine, igTitle, loadExamNamer, videoTitler } from './schedule-labels.mjs';
import { toPosix } from './posix-path.mjs';
import { youtubePublications } from './registry-youtube-view.mjs';
import { loadVideoState } from './registry-video-state.mjs';
import { loadXPosts } from './registry-x-store.mjs';
import { KINDLE_CATALOG_SOURCE, KINDLE_PLAN_LABELS, loadKindleCatalog, planDone, plansOf } from './kindle-catalog.mjs';
import domainsConfig from '../../config/domains.json' with { type: 'json' };

/**
 * @typedef {Object} ScheduleEvent
 * @property {string} id            `${sourceId}:${ref}` 一意
 * @property {string} date          'YYYY-MM-DD' JST
 * @property {string|null} time     'HH:MM' JST
 * @property {'exam'|'x'|'instagram'|'youtube'|'todo'|'note'|'kindle'|'coconala'|'video'|'experiment'|'review'|'revenue'} channel
 * @property {'exam'|'post'|'plan-slot'|'todo-due'|'publish'|'check'} kind
 * @property {string} domain   予定の領域（exam か domains.json の id。バックログはカードの [領域:]、他は CHANNEL_DOMAIN）
 * @property {'planned'|'reserved'|'posted'|'overdue'} status
 * @property {string} label
 * @property {string|null} detail
 * @property {string} [code]         管理番号（DN-####・EXP-###）。名前には混ぜず、詳細にだけ出す
 * @property {'exam-calendar'|'x-campaign'|'x-status'|'ig-status'|'youtube-schedule'|'backlog'|'note-articles'|'kindle-catalog'|'coconala-catalog'|'video-status'|'experiments'|'business-review'|'revenue-calendar'} sourceId
 * @property {string} sourcePath    repo 相対パス
 * @property {string} ref
 */

/**
 * @typedef {Object} SourceReport
 * @property {string} id
 * @property {string} label
 * @property {string} path
 * @property {boolean} ok
 * @property {number} count
 * @property {number} dateless
 * @property {number} legacy
 * @property {Array<{path: string, message: string}>} errors
 */

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 予定の領域（管理画面の切り口）。スケジュールは 1 本の時間軸に集め、領域で絞り込む
 * （領域ごとに予定表を分けると同じ予定を二重に持ち、試験日と商品公開を並べて見られなくなる）。
 */
/**
 * 予定の領域。試験（exam）と、事業の領域（正本 config/domains.json・並びも正本どおり）。
 */
export const DOMAINS = [
  { id: 'exam', label: '試験' },
  ...domainsConfig.domains.map((d) => ({ id: d.id, label: d.label })),
];
/** バックログの [領域:商品] のラベル → 領域 id。 */
const DOMAIN_BY_LABEL = new Map(domainsConfig.domains.flatMap((d) => [[d.label, d.id], [d.id, d.id]]));

/** チャネル → 領域（唯一の写像）。 */
export const CHANNEL_DOMAIN = {
  exam: 'exam',
  note: 'product',
  kindle: 'product',
  coconala: 'product',
  x: 'sns',
  instagram: 'sns',
  youtube: 'sns',
  video: 'sns',
  todo: 'ops', // カードに [領域:] があればそちらが優先（mapBacklogDue）
  experiment: 'strategy',
  review: 'strategy',
  revenue: 'strategy',
};

/** 'YYYY-MM-DD'（または ISO 日時）を JST の暦日に正規化する。解釈できなければ null。 */
function toJstDate(value) {
  if (typeof value !== 'string') return null;
  if (YMD_RE.test(value)) return value;
  const d = jstDayTime(value);
  return d?.date ?? null;
}

/** date+time（JST）を辞書順比較できるキーへ。time が無ければ日の始まり(00:00)として扱う。 */
function keyOf(date, time) {
  return `${date}T${time ?? '00:00'}`;
}

/** date+time（JST）が nowMs 時点より過去か（同時刻は過去扱いにしない＝backlog の due 判定と同じ向き）。 */
function isPastJst(date, time, nowMs) {
  const now = jstDayTime(new Date(nowMs).toISOString());
  return keyOf(date, time) < keyOf(now.date, now.time);
}

/** errors 配列を先頭 cap 件に切り詰め、超過分は総数を1行にまとめる（黙って捨てない）。 */
function capErrors(errors, cap = 5) {
  if (errors.length <= cap) return errors;
  return [...errors.slice(0, cap), { path: '', message: `他 ${errors.length - cap} 件省略（総数 ${errors.length}）` }];
}

// ─── mapper 群（純関数・fs 禁止・現在時刻は nowMs 引数で注入） ─────────────────

/**
 * exam-calendar.json → ScheduleEvent[]。
 * 過去日でも overdue にしない（試験日は「予定が守られたか」を判定する対象ではないアンカー）。
 * onlyExamIds を渡すとその資格だけを対象にする（展開中の資格だけを運用予定に出すため。
 * 候補資格の日程も exam-calendar に蓄積しているが、運用の予定表には混ぜない）。
 * @param {Set<string>|null} [onlyExamIds]
 * @returns {{events: ScheduleEvent[], skipped: number}}
 */
export function mapExamCalendar(json, relPath, onlyExamIds = null) {
  const events = [];
  let skipped = 0;
  for (const [examId, exam] of Object.entries(json?.exams ?? {})) {
    if (onlyExamIds && !onlyExamIds.has(examId)) continue;
    for (const [eventId, ev] of Object.entries(exam?.events ?? {})) {
      if (typeof ev?.date !== 'string' || !YMD_RE.test(ev.date)) {
        skipped += 1;
        continue;
      }
      const ref = `${examId}/${eventId}`;
      events.push({
        id: `exam-calendar:${ref}`,
        date: ev.date,
        time: null,
        channel: 'exam',
        kind: 'exam',
        status: 'planned',
        label: `${exam.label ?? examId} ${ev.label ?? eventId}`,
        detail: null,
        sourceId: 'exam-calendar',
        sourcePath: relPath,
        ref,
      });
    }
  }
  return { events, skipped };
}

/**
 * x-campaigns/*.json の posts[] → ScheduleEvent[]（'plan-slot'）。
 * status は仮に 'planned' を入れる。実予約との消し込みは reconcileXPlan が行う。
 * @returns {ScheduleEvent[]}
 */
export function mapXCampaign(json, relPath, examName = () => null) {
  const posts = Array.isArray(json?.posts) ? json.posts : [];
  return posts.map((post, index) => {
    const ref = `${relPath}#${index}`;
    const label = [examName(post.exam), post.topic ?? post.type].filter(Boolean).join(': ') || 'X の投稿枠';
    return {
      id: `x-campaign:${ref}`,
      date: post.date,
      time: post.time ?? null,
      channel: 'x',
      kind: 'plan-slot',
      status: 'planned',
      label,
      detail: post.topic && post.type ? post.type : null,
      sourceId: 'x-campaign',
      sourcePath: relPath,
      ref,
    };
  });
}

/**
 * 台帳の X の投稿（loadXPosts の行）→ ScheduleEvent[]（実予約・実投稿）。
 * 投稿済みは publishedAt（無ければ publishAt）、それ以外は publishAt から日時を取る。停止（retired）の行は予定に出さない。
 * @param {{ folder: string, key: string, phase: string, publishAt?: string|null, publishedAt?: string|null }[]} posts
 * @param {(post: object) => string} titleOf 予定に出す名前（本文の書き出し）
 * @param {string} relPath sourcePath に載せる台帳のパス
 * @returns {{events: ScheduleEvent[], dateless: number}}
 */
export function mapXPosts(posts, titleOf, relPath, nowMs) {
  const events = [];
  let dateless = 0;
  for (const p of posts) {
    if (p.phase === 'retired') continue;
    const ref = `${p.folder}#${p.key}`;
    const label = titleOf(p) || ref;
    const posted = p.phase === 'posted';
    const dt = jstDayTime(posted ? (p.publishedAt ?? p.publishAt) : p.publishAt);
    if (!dt) { dateless += 1; continue; }
    events.push({
      id: `x-status:${ref}`,
      date: dt.date,
      time: dt.time,
      channel: 'x',
      kind: 'post',
      status: posted ? 'posted' : isPastJst(dt.date, dt.time, nowMs) ? 'overdue' : 'reserved',
      label,
      detail: null,
      sourceId: 'x-status',
      sourcePath: relPath,
      ref,
    });
  }
  return { events, dateless };
}

/** IG status.json が持ちうるフォーマットキー。'reels'（複数形）は fail-safe 旧形式にのみ残る。 */
const IG_FORMAT_KEYS = ['carousel', 'reel', 'reels', 'stories'];
const IG_FORMAT_LABEL = { carousel: '画像の投稿', reel: 'リール', reels: 'リール', stories: 'ストーリーズ' };

/**
 * instagram/**\/status.json → ScheduleEvent[]（実予約・実投稿）。
 * 値が object のキーのみ有効。文字列値（fail-safe 等の旧形式）は legacy カウントで除外する。
 * @returns {{events: ScheduleEvent[], dateless: number, legacy: number}}
 */
export function mapIgStatus(packRel, json, nowMs, titleOf = () => null) {
  const events = [];
  let dateless = 0;
  let legacy = 0;
  const packLabel = basename(packRel);
  for (const formatKey of IG_FORMAT_KEYS) {
    const value = json?.[formatKey];
    if (value === undefined) continue;
    if (typeof value === 'string') { legacy += 1; continue; }
    if (typeof value !== 'object' || value === null) continue;
    const ref = `${packRel}#${formatKey}`;
    const label = `${IG_FORMAT_LABEL[formatKey]}: ${titleOf(packRel, formatKey) ?? packLabel}`;
    if (value.posted_at) {
      const dt = jstDayTime(value.posted_at);
      if (!dt) { dateless += 1; continue; }
      events.push({
        id: `ig-status:${ref}`,
        date: dt.date,
        time: dt.time,
        channel: 'instagram',
        kind: 'post',
        status: 'posted',
        label,
        detail: null,
        sourceId: 'ig-status',
        sourcePath: `content/sns/instagram/${packRel}/status.json`,
        ref,
      });
      continue;
    }
    if (value.scheduled_at) {
      const dt = jstDayTime(value.scheduled_at);
      if (!dt) { dateless += 1; continue; }
      events.push({
        id: `ig-status:${ref}`,
        date: dt.date,
        time: dt.time,
        channel: 'instagram',
        kind: 'post',
        status: isPastJst(dt.date, dt.time, nowMs) ? 'overdue' : 'reserved',
        label,
        detail: null,
        sourceId: 'ig-status',
        sourcePath: `content/sns/instagram/${packRel}/status.json`,
        ref,
      });
      continue;
    }
    dateless += 1;
  }
  return { events, dateless, legacy };
}

/**
 * 台帳の YouTube の公開（youtubePublications の行・旧 Shorts）→ ScheduleEvent[]。
 * 予定として扱うのは publishAt を持つ未停止の行だけ（stopped は予定ではない・publishAt の無い published も対象外）。
 * publishAt 過去は一律 overdue（published でも公開検証フィールドが無い以上 posted と呼ばない・§9）。
 * @param {{ id: string, legacyKey?: string|null, status: string, publishAt?: string|null, title?: string|null }[]} pubs
 * @returns {{events: ScheduleEvent[], skipped: number}}
 */
export function mapYoutubeSchedule(pubs, relPath, nowMs) {
  const events = [];
  let skipped = 0;
  for (const item of Array.isArray(pubs) ? pubs : []) {
    if (item?.status === 'stopped') continue;
    if (!item?.publishAt && item?.status === 'published') continue;
    const dt = jstDayTime(item?.publishAt);
    if (!dt) { skipped += 1; continue; }
    const ref = item.legacyKey ?? item.id ?? `${dt.date}-${dt.time}`;
    const past = isPastJst(dt.date, dt.time, nowMs);
    const status = past ? 'overdue' : item.status === 'published' ? 'reserved' : 'planned';
    events.push({
      id: `youtube-schedule:${ref}`,
      date: dt.date,
      time: dt.time,
      channel: 'youtube',
      kind: 'post',
      status,
      detail: past ? '公開予約時刻を経過・公開実体は未検証（DN-0131）' : null,
      label: item.title ?? ref,
      sourceId: 'youtube-schedule',
      sourcePath: relPath,
      ref,
    });
  }
  return { events, skipped };
}

/**
 * backlog カード（parseBacklog の出力）のうち due を持つものだけ → ScheduleEvent[]。
 * 日付比較は 'YYYY-MM-DD' の文字列比較で可（同形式）。
 * @returns {ScheduleEvent[]}
 */
export function mapBacklogDue(cards, todayKey) {
  return cards
    .filter((c) => c.due)
    .map((c) => ({
      id: `backlog:${c.id ?? c.line}`,
      date: c.due,
      time: null,
      channel: 'todo',
      kind: 'todo-due',
      ...(DOMAIN_BY_LABEL.has(c.domain) ? { domain: DOMAIN_BY_LABEL.get(c.domain) } : {}),
      status: c.due < todayKey ? 'overdue' : 'planned',
      label: c.title,
      ...(c.id ? { code: c.id } : {}),
      detail: null,
      sourceId: 'backlog',
      sourcePath: '.claude/todo/backlog.md',
      ref: c.id ?? String(c.line),
    }));
}

/**
 * x-campaign の計画枠と x-status の実イベントを日単位で消し込む。
 * 計画07:15↔実予約07:50 のように時刻がずれるため時刻突合はできない。
 * 日付ごとに、その日の X 実イベント数だけ計画枠を時刻昇順に取り除き、残った枠だけを返す。
 * @param {ScheduleEvent[]} planSlots x-campaign 由来（channel:'x', kind:'plan-slot'）
 * @param {ScheduleEvent[]} xActualEvents x-status 由来（channel:'x', kind:'post'）
 * @param {string} todayKey 'YYYY-MM-DD'
 * @returns {ScheduleEvent[]}
 */
export function reconcileXPlan(planSlots, xActualEvents, todayKey) {
  const actualCountByDay = new Map();
  for (const ev of xActualEvents) {
    actualCountByDay.set(ev.date, (actualCountByDay.get(ev.date) ?? 0) + 1);
  }
  const byDay = new Map();
  for (const slot of planSlots) {
    if (!byDay.has(slot.date)) byDay.set(slot.date, []);
    byDay.get(slot.date).push(slot);
  }
  const remaining = [];
  for (const [date, slots] of byDay) {
    const sorted = [...slots].sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
    const consumed = actualCountByDay.get(date) ?? 0;
    const left = sorted.slice(consumed);
    for (const slot of left) {
      remaining.push({ ...slot, status: date < todayKey ? 'overdue' : 'planned' });
    }
  }
  return remaining;
}

// ─── 表示補助 ──────────────────────────────────────────────────────────────

/**
 * 月グリッド（月曜始まり・最大6行）。空セルは null。
 * @param {string} monthKey 'YYYY-MM'
 * @returns {(string|null)[][]}
 */
export function buildMonthMatrix(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const w = first.getUTCDay(); // 0=日 .. 6=土
  const leadPad = (w + 6) % 7; // 月曜=0 始まりへ変換
  const cells = [];
  for (let i = 0; i < leadPad; i += 1) cells.push(null);
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(`${monthKey}-${String(d).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

/** 日付キーごとにグループ化し、日内は time 昇順（null は末尾）にソートする。 */
export function groupByDay(events) {
  const map = new Map();
  for (const ev of events) {
    if (!map.has(ev.date)) map.set(ev.date, []);
    map.get(ev.date).push(ev);
  }
  for (const list of map.values()) {
    list.sort((a, b) => {
      if (a.time === b.time) return 0;
      if (a.time === null) return 1;
      if (b.time === null) return -1;
      return a.time.localeCompare(b.time);
    });
  }
  return map;
}

const WEEKDAY_JA = ['日', '月', '火', '水', '木', '金', '土'];

/**
 * 'YYYY-MM-DD' の曜日（日本語1文字）。ホストのローカルタイムゾーンに依存しないよう
 * Date.UTC 経由で計算する（buildMonthMatrix と同じ手法）。CLI・admin 双方の日付見出しで使う。
 */
export function weekdayLabel(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return WEEKDAY_JA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** channel × status の件数集計。 */
/**
 * note 記事の frontmatter → 公開予定・公開実績（商品）。reserved=予約済み、published=公開済み。
 * @param {Array<{rel: string, title: string, status: string, date: string}>} entries
 */
export function mapNoteArticles(entries, todayKey) {
  const events = [];
  for (const e of entries) {
    const date = toJstDate(e.date);
    if (!date || !['reserved', 'published'].includes(e.status)) continue;
    const status = e.status === 'reserved' ? (date < todayKey ? 'overdue' : 'reserved') : 'posted';
    events.push({
      id: `note-articles:${e.rel}`, date, time: null, channel: 'note', kind: 'publish', status,
      label: `note ${e.status === 'reserved' ? '予約' : '公開'}: ${e.title}`, detail: null,
      sourceId: 'note-articles', sourcePath: e.rel, ref: e.rel,
    });
  }
  return events;
}

/**
 * Kindle の書籍の行 → 提出日・公開日（実績）と、catalog.plans[] の予定（出版・販売停止・価格変更・セレクト加入・原稿差し替え）。
 * 予定は KDP への操作を人が承認して行うまでの計画なので、過ぎても実績と呼ばず overdue にする。
 */
export function mapKindleCatalog(books, relPath, todayKey) {
  const events = [];
  for (const b of books ?? []) {
    for (const [field, verb] of [['submittedDate', '提出'], ['publishedDate', '公開']]) {
      const date = toJstDate(b[field]);
      if (!date) continue;
      events.push({
        id: `kindle-catalog:${b.id}:${field}`, date, time: null, channel: 'kindle', kind: 'publish', status: 'posted',
        label: `Kindle ${verb}: ${b.title}`, detail: null, sourceId: 'kindle-catalog', sourcePath: relPath, ref: `${b.id}/${field}`,
      });
    }
    plansOf(b).forEach((p, i) => {
      const date = toJstDate(p.date);
      if (!date) return;
      const price = p.price ? ` ¥${p.price.toLocaleString('ja-JP')}` : '';
      events.push({
        id: `kindle-catalog:${b.id}:plan:${i}`, date, time: null, channel: 'kindle', kind: 'publish',
        status: planDone(b, p) ? 'posted' : todayKey && date < todayKey ? 'overdue' : 'planned',
        label: `Kindle ${KINDLE_PLAN_LABELS[p.action] ?? p.action}${price}: ${b.title}`, detail: p.note ?? null,
        sourceId: 'kindle-catalog', sourcePath: relPath, ref: `${b.id}/plans/${i}`,
      });
    });
  }
  return events;
}

/** ココナラ catalog（coconala-catalog.mjs parseCatalog の結果）→ 出品日（商品）。 */
export function mapCoconalaCatalog(catalog, relPath) {
  const events = [];
  for (const svc of Object.values(catalog ?? {})) {
    const date = toJstDate(svc.listedAt);
    if (!date) continue;
    events.push({
      id: `coconala-catalog:${svc.id}`, date, time: null, channel: 'coconala', kind: 'publish', status: 'posted',
      label: `ココナラ 出品: ${svc.title}`, detail: null, sourceId: 'coconala-catalog', sourcePath: relPath, ref: svc.id,
    });
  }
  return events;
}

/** コンテンツ台帳（loadVideoState）→ 動画パック派生物の公開予定・公開実績（SNS）。 */
export function mapVideoStatus(json, relPath, todayKey, titleOf = () => null) {
  const events = [];
  for (const [packId, pack] of Object.entries(json?.packs ?? {})) {
    for (const [kind, d] of Object.entries(pack?.derivatives ?? {})) {
      const items = Array.isArray(d) ? d : [d];
      items.forEach((it, i) => {
        const published = toJstDate(it?.publishedAt);
        const scheduled = toJstDate(it?.publishAt);
        const date = published ?? scheduled;
        if (!date) return;
        const status = published ? 'posted' : date < todayKey ? 'overdue' : 'reserved';
        const ref = `${packId}/${kind}${items.length > 1 ? `/${i}` : ''}`;
        events.push({
          id: `video-status:${ref}`, date, time: null, channel: 'video', kind: 'post', status,
          label: `${kind === 'shorts' ? 'ショート動画' : '動画'}: ${titleOf(packId, kind, it) ?? packId}`, detail: it?.url ?? null, sourceId: 'video-status', sourcePath: relPath, ref,
        });
      });
    }
  }
  return events;
}

/** experiments.json → 実行中の実験の再計測期限（経営）。終了済み（done/closed）は出さない。 */
export function mapExperiments(list, relPath, todayKey) {
  const events = [];
  for (const x of list ?? []) {
    const date = toJstDate(x?.next_check_date);
    if (!date || ['done', 'closed', 'cancelled', 'abandoned'].includes(x.status)) continue;
    events.push({
      id: `experiments:${x.id}`, date, time: null, channel: 'experiment', kind: 'check',
      status: date < todayKey ? 'overdue' : 'planned',
      label: `実験の再計測: ${x.title ?? x.id}`, code: x.id, detail: null, sourceId: 'experiments', sourcePath: relPath, ref: x.id,
    });
  }
  return events;
}

/** 事業レビュー（最新の review-*.json）→ 次回レビュー日（経営）。資格×頻度ごとに最新の 1 件だけ。 */
export function mapBusinessReviews(reviews, todayKey) {
  const latest = new Map();
  for (const r of reviews) {
    const key = `${r.json?.qualification}/${r.json?.cadence}`;
    const prev = latest.get(key);
    if (!prev || (r.json?.createdAt ?? '') > (prev.json?.createdAt ?? '')) latest.set(key, r);
  }
  const events = [];
  for (const r of latest.values()) {
    const date = toJstDate(r.json?.nextReviewDate);
    if (!date) continue;
    const cadence = r.json.cadence === 'monthly' ? '月次' : r.json.cadence === 'weekly' ? '週次' : r.json.cadence;
    events.push({
      id: `business-review:${r.rel}`, date, time: null, channel: 'review', kind: 'check',
      status: date < todayKey ? 'overdue' : 'planned',
      label: `${cadence}事業レビュー（${r.json.qualification === 'all' ? '全体' : r.json.qualification}）`, detail: null,
      sourceId: 'business-review', sourcePath: r.rel, ref: r.rel,
    });
  }
  return events;
}

export function summarize(events) {
  const out = {};
  for (const ev of events) {
    if (!out[ev.channel]) out[ev.channel] = {};
    out[ev.channel][ev.status] = (out[ev.channel][ev.status] ?? 0) + 1;
  }
  return out;
}

// ─── I/O 集約 ──────────────────────────────────────────────────────────────

function readJsonFile(abs) {
  return JSON.parse(readFileSync(abs, 'utf8'));
}

function readExamCalendar(rootDir) {
  const relPath = datasetPath('config.exam-calendar');
  try {
    const json = readJsonFile(join(rootDir, relPath));
    const registry = readJsonFile(join(rootDir, datasetPath('config.qualification-registry')));
    const { events, skipped } = mapExamCalendar(json, relPath, new Set(activeIds(registry)));
    const errors = skipped > 0
      ? [{ path: relPath, message: `${skipped} 件の event が不正な日付形式でスキップ` }]
      : [];
    return {
      events,
      report: { id: 'exam-calendar', label: 'exam', path: relPath, ok: true, count: events.length, dateless: 0, legacy: 0, errors },
    };
  } catch (err) {
    return {
      events: [],
      report: { id: 'exam-calendar', label: 'exam', path: relPath, ok: false, count: 0, dateless: 0, legacy: 0, errors: [{ path: relPath, message: String(err?.message ?? err) }] },
    };
  }
}

/** 収益カレンダー（config/revenue-calendar.json × exam-calendar の試験日）。試験日が過ぎた起点は pending（日付を推測しない） */
function readRevenueCalendar(rootDir, todayKey) {
  const relPath = datasetPath('config.revenue-calendar');
  try {
    const config = readJsonFile(join(rootDir, relPath));
    const exam = readJsonFile(join(rootDir, datasetPath('config.exam-calendar')));
    const { events, pending, errors } = mapRevenueCalendar(config, exam, relPath, todayKey, readJsonFile(join(rootDir, datasetPath('config.qualification-registry'))));
    return {
      events,
      pending,
      report: { id: 'revenue-calendar', label: 'revenue', path: relPath, ok: errors.length === 0, count: events.length, dateless: 0, legacy: 0, errors },
    };
  } catch (err) {
    return {
      events: [],
      pending: [],
      report: { id: 'revenue-calendar', label: 'revenue', path: relPath, ok: false, count: 0, dateless: 0, legacy: 0, errors: [{ path: relPath, message: String(err?.message ?? err) }] },
    };
  }
}

function readXCampaigns(rootDir) {
  const dirRel = 'content/sns/x/campaigns';
  const dirAbs = join(rootDir, dirRel);
  const events = [];
  const errors = [];
  let ok = true;
  try {
    const examName = loadExamNamer(rootDir);
    const files = readdirSync(dirAbs).filter((f) => f.endsWith('.json')).sort();
    for (const f of files) {
      const relPath = `${dirRel}/${f}`;
      try {
        const json = readJsonFile(join(dirAbs, f));
        events.push(...mapXCampaign(json, relPath, examName));
      } catch (err) {
        errors.push({ path: relPath, message: String(err?.message ?? err) });
      }
    }
  } catch (err) {
    ok = false;
    errors.push({ path: dirRel, message: String(err?.message ?? err) });
  }
  return {
    events,
    report: { id: 'x-campaign', label: 'x-campaign', path: dirRel, ok, count: events.length, dateless: 0, legacy: 0, errors: capErrors(errors) },
  };
}

function readXStatus(rootDir, nowMs) {
  const dirRel = datasetDir('registry.x');
  const events = [];
  const errors = [];
  let dateless = 0;
  let ok = true;
  try {
    // 退避アカウントの行（legacyKey が draft/_archive-… のように _ で始まる階層）は対象外（従来の走査と同じ範囲）。
    const posts = loadXPosts(rootDir).filter((p) => p.folder && !/\/_/.test(p.row.legacyKey ?? ''));
    const examName = loadExamNamer(rootDir);
    // 本文の無い行は、本文を残していない過去の投稿。資格までしか分からない
    const titleOf = (p) => [examName(p.exam), firstLine(p.text) ?? 'X の投稿（本文の記録なし）'].filter(Boolean).join(': ');
    const mapped = mapXPosts(posts, titleOf, dirRel, nowMs);
    events.push(...mapped.events);
    dateless += mapped.dateless;
  } catch (err) {
    ok = false;
    errors.push({ path: dirRel, message: String(err?.message ?? err) });
  }
  return {
    events,
    report: { id: 'x-status', label: 'x-status', path: dirRel, ok, count: events.length, dateless, legacy: 0, errors: capErrors(errors) },
  };
}

function readIgStatus(rootDir, nowMs) {
  const dirRel = 'content/sns/instagram';
  const dirAbs = join(rootDir, dirRel);
  const events = [];
  const errors = [];
  let dateless = 0;
  let legacy = 0;
  let ok = true;
  try {
    // globSync は Node 22+ のため使わない（本リポジトリは Node 20）。readdirSync recursive で自前 walk。
    const entries = readdirSync(dirAbs, { recursive: true });
    const statusEntries = entries.filter((e) => basename(e) === 'status.json');
    for (const entry of statusEntries) {
      // Windows は '\' 区切りを返す。表示・パス構築は '/' に正規化する。
      const entryPosix = entry.split('\\').join('/');
      const packRel = entryPosix.replace(/\/status\.json$/, '');
      const relPath = `${dirRel}/${entryPosix}`;
      try {
        const json = readJsonFile(join(dirAbs, entry));
        const mapped = mapIgStatus(packRel, json, nowMs, (pack, format) => igTitle(rootDir, pack, format));
        events.push(...mapped.events);
        dateless += mapped.dateless;
        legacy += mapped.legacy;
      } catch (err) {
        errors.push({ path: relPath, message: String(err?.message ?? err) });
      }
    }
  } catch (err) {
    ok = false;
    errors.push({ path: dirRel, message: String(err?.message ?? err) });
  }
  return {
    events,
    report: { id: 'ig-status', label: 'ig-status', path: dirRel, ok, count: events.length, dateless, legacy, errors: capErrors(errors) },
  };
}

function readYoutubeSchedule(rootDir, nowMs) {
  const relPath = datasetDir('registry.youtube');
  try {
    const pubs = youtubePublications(rootDir, { legacyOnly: true });
    const { events, skipped } = mapYoutubeSchedule(pubs, relPath, nowMs);
    const errors = skipped > 0
      ? [{ path: relPath, message: `${skipped} 件の item が不正な publishAt でスキップ` }]
      : [];
    return {
      events,
      report: { id: 'youtube-schedule', label: 'youtube', path: relPath, ok: true, count: events.length, dateless: 0, legacy: 0, errors },
    };
  } catch (err) {
    return {
      events: [],
      report: { id: 'youtube-schedule', label: 'youtube', path: relPath, ok: false, count: 0, dateless: 0, legacy: 0, errors: [{ path: relPath, message: String(err?.message ?? err) }] },
    };
  }
}

function readBacklogDue(rootDir, todayKey) {
  const relPath = '.claude/todo/backlog.md';
  try {
    const text = readFileSync(join(rootDir, relPath), 'utf8');
    const cards = parseBacklog(text);
    const events = mapBacklogDue(cards, todayKey);
    return {
      events,
      report: { id: 'backlog', label: 'todo', path: relPath, ok: true, count: events.length, dateless: 0, legacy: 0, errors: [] },
    };
  } catch (err) {
    return {
      events: [],
      report: { id: 'backlog', label: 'todo', path: relPath, ok: false, count: 0, dateless: 0, legacy: 0, errors: [{ path: relPath, message: String(err?.message ?? err) }] },
    };
  }
}

/** 1 ソースを読んで {events, report} にする共通の包み（失敗は ok:false で報告し、他ソースを道連れにしない）。 */
function readSource(id, label, relPath, fn) {
  try {
    const events = fn();
    return { events, report: { id, label, path: relPath, ok: true, count: events.length, dateless: 0, legacy: 0, errors: [] } };
  } catch (err) {
    return { events: [], report: { id, label, path: relPath, ok: false, count: 0, dateless: 0, legacy: 0, errors: [{ path: relPath, message: String(err?.message ?? err) }] } };
  }
}

/** frontmatter の単純な `key: value` を読む（note 記事の予約・公開日だけに使う軽量版）。 */
function frontmatterOf(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const out = {};
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z]+):\s*"?([^"]*?)"?\s*$/);
    if (kv) out[kv[1]] = kv[2];
  }
  return out;
}

function readNoteArticles(rootDir, todayKey) {
  const relRoot = 'content/note';
  return readSource('note-articles', 'note', relRoot, () => {
    const entries = [];
    const walk = (rel) => {
      const dir = join(rootDir, rel);
      for (const file of listFiles(dir, { match: (_path, name) => /^article(-[^/\\]+)?\.md$/.test(name) })) {
        const child = `${rel}/${toPosix(relative(dir, file))}`;
        const fm = frontmatterOf(readFileSync(file, 'utf8'));
        if (fm.notePublishedAt) entries.push({ rel: child, title: fm.title || basename(dirname(child)), status: fm.noteStatus ?? '', date: fm.notePublishedAt });
      }
    };
    walk(relRoot);
    return mapNoteArticles(entries, todayKey);
  });
}

function readKindleCatalog(rootDir, todayKey) {
  const relPath = KINDLE_CATALOG_SOURCE;
  return readSource('kindle-catalog', 'kindle', relPath, () => mapKindleCatalog(loadKindleCatalog(rootDir), relPath, todayKey));
}

async function readCoconalaCatalog(rootDir) {
  const relPath = 'src/lib/coconala-services.ts';
  try {
    const { parseCatalog } = await import('./coconala-catalog.mjs');
    return readSource('coconala-catalog', 'coconala', relPath, () => mapCoconalaCatalog(parseCatalog(readFileSync(join(rootDir, relPath), 'utf8')), relPath));
  } catch (err) {
    return readSource('coconala-catalog', 'coconala', relPath, () => { throw err; });
  }
}

function readVideoStatus(rootDir, todayKey) {
  const relPath = 'content/registry';
  return readSource('video-status', 'video', relPath, () => mapVideoStatus(loadVideoState(rootDir), relPath, todayKey, videoTitler(rootDir)));
}

function readExperiments(rootDir, todayKey) {
  const relPath = datasetPath('business.experiments');
  return readSource('experiments', 'experiment', relPath, () => {
    const json = readJsonFile(join(rootDir, relPath));
    const list = Array.isArray(json) ? json : (json.experiments ?? Object.values(json));
    return mapExperiments(list, relPath, todayKey);
  });
}

function readBusinessReviews(rootDir, todayKey) {
  const relDir = datasetDir('business.review');
  return readSource('business-review', 'review', relDir, () => {
    const reviews = readdirSync(join(rootDir, relDir))
      .filter((f) => /^review-.*\.json$/.test(f))
      .map((f) => ({ rel: `${relDir}/${f}`, json: readJsonFile(join(rootDir, relDir, f)) }));
    return mapBusinessReviews(reviews, todayKey);
  });
}

/**
 * 13 ソースを独立に読み、共通 ScheduleEvent[] へ集約する（読み取り専用）。各予定に domain（領域）を付ける。
 * 1 ソースの失敗は他ソースを道連れにしない（各々 try/catch 済みの read*関数を呼ぶだけ）。
 * @param {string} rootDir リポジトリルート（絶対パス）
 * @param {{nowMs?: number}} [opts]
 * @returns {Promise<{events: ScheduleEvent[], sources: SourceReport[], generatedAt: string}>}
 */
export async function collectScheduleEvents(rootDir, { nowMs = Date.now() } = {}) {
  const todayKey = todayJst(nowMs);

  const exam = readExamCalendar(rootDir);
  const campaign = readXCampaigns(rootDir);
  const xStatus = readXStatus(rootDir, nowMs);
  const igStatus = readIgStatus(rootDir, nowMs);
  const youtube = readYoutubeSchedule(rootDir, nowMs);
  const backlog = readBacklogDue(rootDir, todayKey);
  const note = readNoteArticles(rootDir, todayKey);
  const kindle = readKindleCatalog(rootDir, todayKey);
  const coconala = await readCoconalaCatalog(rootDir);
  const video = readVideoStatus(rootDir, todayKey);
  const experiments = readExperiments(rootDir, todayKey);
  const reviews = readBusinessReviews(rootDir, todayKey);
  const revenue = readRevenueCalendar(rootDir, todayKey);

  const xActual = xStatus.events;
  const xPlanRemaining = reconcileXPlan(campaign.events, xActual, todayKey);

  const events = [
    ...exam.events,
    ...xPlanRemaining,
    ...xActual,
    ...igStatus.events,
    ...youtube.events,
    ...backlog.events,
    ...note.events,
    ...kindle.events,
    ...coconala.events,
    ...video.events,
    ...experiments.events,
    ...reviews.events,
    ...revenue.events,
  ]
    .map((e) => ({ ...e, domain: e.domain ?? CHANNEL_DOMAIN[e.channel] ?? 'ops' }))
    .sort((a, b) => keyOf(a.date, a.time).localeCompare(keyOf(b.date, b.time)));

  // x-campaign の SourceReport は「消し込み後に残った件数」を count にする
  // （events に実際に入るのはこの残数だけなので、ここが 0 件と読めていないの区別を保つ対象）。
  const campaignReport = { ...campaign.report, count: xPlanRemaining.length };

  return {
    events,
    sources: [exam.report, campaignReport, xStatus.report, igStatus.report, youtube.report, backlog.report, note.report, kindle.report, coconala.report, video.report, experiments.report, reviews.report, revenue.report],
    revenuePending: revenue.pending,
    generatedAt: new Date(nowMs).toISOString(),
  };
}
