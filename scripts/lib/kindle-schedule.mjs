/**
 * kindle-schedule.mjs — Kindle の新しい巻を出す順番と週の枠を決める pure module（判断の正本は content/kindle/strategy.md §4）。
 *
 * KDP が新しく作れる本はフォーマットごとに週の上限があり、日曜 0 時（UTC）にリセットされる。予定は週の枠を超えて積まない。
 * 使うのは npm run kindle-schedule（台帳の plans の組み直し）、check-products（枠の超過を止める）、check-kindle-plans（残りの見通し）。
 */
import { KINDLE_RETIRE_ACTIONS, planDone, plansOf } from './kindle-catalog.mjs'

/** 電子書籍の新しい本を 1 週（日曜リセット）に作れる数。第三者の解説の値で、実測（2026-11-29 は 2 冊で停止）と一致する */
export const KDP_WEEKLY_NEW_TITLES = 2

/**
 * 科目の順（建設部門二次）。KDP の受取（2026-07〜11）が多い順。道路は note の販売が多いので受取より前に置く。
 * 施工計画（c-06）は 2026-11 の受取が最多（¥5,518）なので先頭に置き、分冊の効果を最初に確かめる（2026-12-04 運営者決定）
 */
const C_SUBJECT_ORDER = ['c-06', 'c-04', 'c-05', 'c-02', 'c-11', 'c-01', 'c-03', 'c-07', 'c-09', 'c-10', 'c-08']

/**
 * 系列の順と公開の期限。先頭から枠を使う（出す本の範囲は strategy.md §2）。
 * 0: 測量士・測量士補（2026-12-02 運営者の指示で先頭。試験 5/16 の前に出し切る。過去問は 2026-12-04 に R06〜R08・R04〜R05 の 2 巻に分け、どの本も新しい年度の巻から出す）→ 1: 建設部門二次（売上の約 8 割。週に 1 科目の 2 巻） → 2: 土木一次 → 3: 総監択一 → 4: 土木二次
 * 土木二次の今出せる 2 冊（i-03・i-04）は 2026-12-04 の運営者決定で先行をやめ、土木二次の系列に戻した（試験 10 月・期限 8 月末に間に合い、空いた 2 枠で建設部門二次が 1 週早まる）
 * 予定の無い系列・巻は並ばない
 */
export const KINDLE_QUEUE_GROUPS = [
  // qualification-ssot: allow 公開順の系列の表示名（資格名の写しではない）
  { key: 'surveyor', label: '測量士・測量士補', match: /^s-\d\d(-r\d{4})?$/, deadline: '2027-03-31' },
  // qualification-ssot: allow 公開順の系列の表示名（資格と区分と科目群をまとめた呼び名で、資格名の写しではない）
  { key: 'pe-construction', label: '技術士 建設部門二次', match: /^c-\d\d-r\d{4}$/, deadline: '2027-05-31' },
  { key: 'civil-first', label: '土木 第1次検定', match: /^e-\d\d-r\d{4}$/, deadline: '2027-05-31' },
  { key: 'cem', label: '総監 択一', match: /^b-[rh]\d/, deadline: '2027-05-31' },
  { key: 'civil-second', label: '土木 第2次検定', match: /^[ij]-/, deadline: '2027-08-31' },
  // 2026-12-09 運営者決定: 技術士一次 専門科目の新しい 5 部門（衛生工学・環境・応用理学・経営工学・情報工学）を 3 年ごとの直近 2 巻ずつ。試験 11 月・期限 9 月末（strategy.md §4）
  { key: 'pe-first', label: '技術士 第一次試験', match: /^d-\d\d-r\d{4}$/, deadline: '2027-09-30' },
]

const SURVEYOR_GROUP = KINDLE_QUEUE_GROUPS.findIndex((g) => g.key === 'surveyor')

const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10)
/** その日を含む枠の週の始まり（日曜） */
export const slotWeekStart = (date) => addDays(date, -new Date(`${date}T00:00:00Z`).getUTCDay())

// 年度の部分（-r0305・-h29r01 など）を除いた元の本の id と、その巻の最初の年度（令和は平成より新しい）
const seriesOf = (id) => id.replace(/-[rh]\d[\drh]*$/, '')
const startYear = (id) => {
  const m = /-([rh])(\d\d)/.exec(id)
  return m ? (m[1] === 'r' ? 100 : 0) + Number(m[2]) : 0
}

/** まだ作っていない新しい巻（出品できる・制作中で、公開の予定が済んでいない） */
const isQueued = (b) => (b.status === 'ready' || b.status === 'draft') && plansOf(b).some((p) => p.action === 'publish' && !p.done)

/** 出す順（純粋）。予定のある未提出の巻だけが対象（予定を外した巻は保留） */
export function publishQueue(books) {
  const rank = (b) => {
    const group = KINDLE_QUEUE_GROUPS.findIndex((g) => g.match.test(b.id))
    const subject = C_SUBJECT_ORDER.indexOf(b.id.slice(0, 4))
    return [group < 0 ? KINDLE_QUEUE_GROUPS.length : group, subject]
  }
  return (books ?? []).filter(isQueued).sort((a, b) => {
    const [ra, rb] = [rank(a), rank(b)]
    for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) return ra[i] - rb[i]
    // 測量士は本をまたいで新しい年度の巻から（測量士補と午前の R06〜R08 を先に揃える）。年度の無い巻（午後）はその後
    if (ra[0] === SURVEYOR_GROUP) return startYear(b.id) - startYear(a.id) || a.id.localeCompare(b.id, 'en', { numeric: true })
    // 同じ元の本の中は新しい年度から。年度の無い id（土木二次）は id の順
    return seriesOf(a.id).localeCompare(seriesOf(b.id)) || startYear(b.id) - startYear(a.id) || a.id.localeCompare(b.id, 'en', { numeric: true })
  })
}

/** today を含む週で既に使った枠（審査中・販売中になった巻のうち、提出日か公開の予定がその週のもの） */
export function usedSlots(books, today) {
  const week = slotWeekStart(today)
  return (books ?? []).filter((b) => {
    if (b.status !== 'in_review' && b.status !== 'live') return false
    const date = b.submittedDate ?? plansOf(b).find((p) => p.action === 'publish')?.date
    return Boolean(date) && slotWeekStart(date) === week
  }).length
}

/**
 * 週の枠に沿った予定を作る（純粋）。
 * 新しい巻の予定日は月曜（今週に枠が残っていれば今日）。今の本を外す予定（原稿の差し替え・販売停止）と
 * それに伴う価格変更・セレクト加入は、置き換える巻がすべて出た翌週の月曜にする。
 * @returns {{ publish: Map<string,string>, followUps: Map<string,string> }} id → 予定日
 */
export function buildKindleSchedule(books, today) {
  const week = slotWeekStart(today)
  let used = usedSlots(books, today)
  let weekIndex = 0
  const publish = new Map()
  for (const b of publishQueue(books)) {
    if (used >= KDP_WEEKLY_NEW_TITLES) { weekIndex += 1; used = 0 }
    const monday = addDays(week, weekIndex * 7 + 1)
    publish.set(b.id, monday < today ? today : monday)
    used += 1
  }
  const followUps = new Map()
  for (const b of books ?? []) {
    if (b.status !== 'live') continue
    const pending = plansOf(b).filter((p) => !planDone(b, p))
    if (!pending.some((p) => KINDLE_RETIRE_ACTIONS.includes(p.action))) continue
    const dates = (b.supersededBy ?? []).map((id) => publish.get(id)).filter(Boolean).sort()
    if (dates.length) followUps.set(b.id, addDays(slotWeekStart(dates.at(-1)), 8))
  }
  return { publish, followUps }
}

/** 予定を台帳の行へ書き込む（行を直接書き換える）。書き換えた予定の数を返す */
export function applyKindleSchedule(books, { publish, followUps }) {
  let changed = 0
  const set = (plan, date) => { if (plan.date !== date) { plan.date = date; changed += 1 } }
  for (const b of books) {
    if (publish.has(b.id)) for (const p of b.plans.filter((x) => x.action === 'publish' && !x.done)) set(p, publish.get(b.id))
    if (followUps.has(b.id)) for (const p of b.plans.filter((x) => x.action !== 'publish' && !planDone(b, x))) set(p, followUps.get(b.id))
  }
  return changed
}

/** 新しく作る巻の予定が週の枠を超えていないか（純粋・壁時計に依らない） */
export function weeklyLimitErrors(books) {
  const byWeek = new Map()
  for (const b of (books ?? []).filter(isQueued)) {
    const date = plansOf(b).find((p) => p.action === 'publish' && !p.done)?.date
    if (!date) continue
    const week = slotWeekStart(date)
    byWeek.set(week, [...(byWeek.get(week) ?? []), b.id])
  }
  return [...byWeek].filter(([, ids]) => ids.length > KDP_WEEKLY_NEW_TITLES).sort()
    .map(([week, ids]) => `${week} の週の公開の予定が ${ids.length} 冊（上限 ${KDP_WEEKLY_NEW_TITLES}）: ${ids.join(' ')}（npm run kindle-schedule -- --commit で組み直す）`)
}

/** 系列ごとの残りの冊数・最後の予定日・期限を過ぎる冊数（純粋） */
export function queueOutlook(books) {
  const queued = publishQueue(books)
  return KINDLE_QUEUE_GROUPS.map((g) => {
    const dates = queued.filter((b) => KINDLE_QUEUE_GROUPS.find((x) => x.match.test(b.id)) === g).map((b) => plansOf(b).find((p) => p.action === 'publish' && !p.done)?.date).filter(Boolean).sort()
    return { label: g.label, count: dates.length, last: dates.at(-1) ?? null, deadline: g.deadline, late: dates.filter((d) => d > g.deadline).length }
  }).filter((r) => r.count > 0)
}
