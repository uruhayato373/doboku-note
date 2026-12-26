import { readFileSync, readdirSync, existsSync, mkdirSync, unlinkSync, openSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { isKdpTargetBook, kdpLiveBookIdsAsOf, loadKindleCatalogIfPresent } from './kindle-catalog.mjs';
import { resolveMovedPath } from './repository-paths.mjs';
import { jstDayOf as jst } from './jst-date.mjs';
import { readJson } from './json-io.mjs';
import { datasetDir, datasetFiles, datasetPath } from './datasets.mjs';
import { latestReport } from './metric-reports.mjs';
import { evidenceOf } from './metric-status.mjs';
import { isNoteMonthFinalized, noteMonthsPendingFinalization, noteSalesFinalizeDate } from './net-receipts.mjs';
import { classifyProduct, classifySale, withSaleProducts } from './product-lineup.mjs';
import { qualificationKey } from './sales-by-qualification.mjs';
import { readDataset, readDatasetIf } from './dataset-io.mjs';
import { writeDataset } from './dataset-write.mjs';
import { BUSINESS_CHANNELS, lastDayOfMonth } from './dataset-schema-parts.mjs';
import { addDays, isoWeekKey as weekOfDay, reviewWindowOfWeek } from './review-week.mjs';

export const DIRECTION = datasetPath('config.business-direction');
export const RECORDS = datasetDir('business.measurement');
export const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export { jst };
export { addDays } from './review-week.mjs';
export { readJson };
const required = (ok, message) => { if (!ok) throw new Error(message); };
const validDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const nonempty = (s) => typeof s === 'string' && s.trim().length >= 3 && s.length <= 4000;
export function direction(root) {
  const c = readJson(root, DIRECTION);
  // 重点資格の名前は qualification-registry.json から引く（business-direction.json に写さない）
  const registry = readDataset(root, 'config.qualification-registry');
  c.qualifications = c.qualifications.map(q => ({ ...q, label: registry.qualifications.find(r => r.id === q.id)?.label ?? q.id }));
  required(c.schemaVersion === 1 && nonempty(c.positioning) && c.qualifications.length > 0, '事業方針が不正です');
  required(new Set(c.qualifications.map(q => q.id)).size === c.qualifications.length, '資格IDが重複しています');
  required(new Set(c.metrics.map(m => m.id)).size === c.metrics.length && c.metrics.every(m => nonempty(m.definition)), '指標定義が不正です');
  const scopes = new Set(['all', ...c.qualifications.map(q => q.id)]);
  required(c.metrics.every(m => !m.appliesTo || (Array.isArray(m.appliesTo) && m.appliesTo.length > 0 && m.appliesTo.every(x => scopes.has(x)))), '指標の適用資格が不正です');
  return c;
}
export function reviewPeriod(cadence, today = jst()) {
  required(['weekly', 'monthly'].includes(cadence) && validDay(today), 'レビュー周期・日付が不正です');
  if (cadence === 'monthly') {
    const endDate = addDays(`${today.slice(0, 7)}-01`, -1);
    return { startDate: `${endDate.slice(0, 7)}-01`, endDate };
  }
  // 週次は今日を含む回（レビューの週）が振り返る前の完了週（review-week.mjs が唯一の換算）
  return reviewWindowOfWeek(weekOfDay(today));
}
/**
 * GSC の確定データは終了日から4日未満だと揃わない。取得対象の期間はここだけで決める。
 * 未確定の期間は skip として返し、確定済みの期間の取得を巻き込んで止めない
 * （月初1〜4日の金曜に月次の throw で週次も含む fetch-metrics 全体が落ちた欠陥の是正）。
 */
export const GSC_FINAL_LAG_DAYS = 4;
export function duePeriods(cadences, today = jst()) {
  const due = [], skipped = [];
  for (const cadence of cadences) {
    const period = reviewPeriod(cadence, today);
    if (period.endDate > addDays(today, -GSC_FINAL_LAG_DAYS)) skipped.push({ cadence, period, reason: 'gsc-final-data-not-yet-due' });
    else due.push({ cadence, period });
  }
  return { due, skipped };
}
/** 週キー・週の期間の換算は review-week.mjs が唯一の実装（ここは再公開だけ） */
export { isoWeekKey, weekPeriod } from './review-week.mjs';
export const samePeriod = (a, b) => a?.startDate === b?.startDate && a?.endDate === b?.endDate;
// 記録は追記のみで中身を書き換えない。2026-10-02 以前の記録は旧パス（.claude/state/…）で他の記録・計測を指しているので、
// 読み込み時に参照パス（file・snapshot・source・supersedes）だけを移動後の位置へ読み替える（ファイルとハッシュは不変）
const REF_KEYS = new Set(['file', 'snapshot', 'source', 'supersedes']);
const withMovedRefs = (v) => Array.isArray(v) ? v.map(withMovedRefs)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, REF_KEYS.has(k) && typeof x === 'string' ? resolveMovedPath(x) : withMovedRefs(x)]))
  : v;
export function records(root) {
  const dir = join(root, RECORDS);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => /^(measurement|snapshot|review|target)-[\w-]+\.json$/.test(f)).sort().map(f => ({ ...withMovedRefs(readJson(root, `${RECORDS}/${f}`)), file: `${RECORDS}/${f}` }));
}
/**
 * 記録を検証するときの事業方針。レビュー/目標は参照するスナップショットに凍結された strategy を正とする
 * （重点資格を後から増やしても過去記録は不変＝「過去の目標は追記履歴に残す」。2026-09-15 に RCCM 追加で
 * 過去レビューが『重点資格をすべて確認』で偽赤になったのを是正）。スナップショット参照が無い記録は現行方針。
 */
export function strategyForRecord(record, rows, config) {
  const snap = record.snapshot ? rows.find(x => x.kind === 'snapshot' && x.file === record.snapshot) : null;
  return snap?.strategy?.qualifications && snap.strategy.metrics ? snap.strategy : config;
}
export function currentRecords(rows, kind) {
  const replaced = new Set(rows.map(r => r.supersedes).filter(Boolean));
  return rows.filter(r => r.kind === kind && !replaced.has(r.file)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
/** その期間の初日に適用中の目標（訂正済みを除いた最新）。無ければ undefined（達成の判定をしない） */
export function applicableTarget(history, qualification, metric, startDate) {
  return currentRecords(history, 'target').find(t => t.qualification === qualification && t.metric === metric && t.effectiveDate <= startDate);
}
export function validateRecord(record, config, history = [], now = new Date()) {
  const r = record, scopes = ['all', ...config.qualifications.map(q => q.id)];
  required(['measurement', 'review', 'target', 'snapshot'].includes(r.kind), '記録種別が不正です');
  required(scopes.includes(r.qualification), '対象資格が不正です');
  required(validDay(r.period?.startDate) && validDay(r.period?.endDate) && r.period.startDate <= r.period.endDate && r.period.endDate < jst(now), '計測は終了した期間の日付を指定してください');
  if (r.supersedes) {
    const old = history.find(x => x.file === r.supersedes);
    required(old && currentRecords(history, r.kind).some(x => x.file === old.file) && old.kind === r.kind && old.qualification === r.qualification && samePeriod(old.period, r.period), '訂正先は同じ種類・資格・期間の最新記録に限ります');
    if (r.kind === 'measurement') required(old.channel === r.channel && old.subject === r.subject, '異なる対象・チャネルの計測は訂正できません');
    if (r.kind === 'review') required(old.cadence === r.cadence, 'レビュー周期が異なります');
    if (r.kind === 'target') required(old.metric === r.metric, '指標が異なります');
  }
  if (r.kind === 'measurement') {
    required(BUSINESS_CHANNELS.includes(r.channel), '計測元が不正です');
    required(nonempty(r.source) && r.source.length <= 500 && !/[?]|(?:token|password|secret|BEGIN PRIVATE KEY)/i.test(r.source), '出典は秘密情報・URLクエリを含めず記録してください');
    required(nonempty(r.subject) && ['complete', 'partial'].includes(r.coverage), '計測対象と完全性を指定してください');
    required(r.values && Object.keys(r.values).length > 0, '計測値がありません');
    // subject が指標 id の計測は、その指標 1 つだけを持つ（完全性は記録単位なので、完全性の違う指標を同じ記録に混ぜない）
    if (config.metrics.some(m => m.id === r.subject)) required(Object.keys(r.values).length === 1 && Object.hasOwn(r.values, r.subject), '指標単位の計測はその指標だけを記録してください');
    for (const [key, value] of Object.entries(r.values)) {
      const metric = config.metrics.find(m => m.id === key && m.channel === r.channel);
      required(metric && (value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && Number.isInteger(value))), '計測値・指標が不正です');
    }
    validateInstagramEntry(r, config);
    required(!currentRecords(history, 'measurement').some(x => x.channel === r.channel && x.qualification === r.qualification && x.subject === r.subject && samePeriod(x.period, r.period) && x.file !== r.supersedes), '同じ計測があります。訂正先を指定すると履歴を残して更新できます');
  }
  if (r.kind === 'target') {
    required(config.metrics.some(m => m.id === r.metric) && Number.isFinite(r.value) && r.value >= 0 && ['at-least', 'at-most'].includes(r.direction), '目標値・方向が不正です');
    required(validDay(r.effectiveDate) && validDay(r.reviewDate) && r.reviewDate > r.effectiveDate && nonempty(r.reason), '目標の適用日・見直し日・設定理由が必要です');
    const baseline = history.find(x => x.file === r.snapshot && x.kind === 'snapshot');
    required(baseline && samePeriod(baseline.period, r.period), '基準となる計測スナップショットが必要です');
    const row = baseline.cells.find(x => x.metric === r.metric && x.qualification === r.qualification);
    required(row && row.value != null && row.coverage === 'complete', '目標には対象範囲が揃った実測基準が必要です');
  }
  if (r.kind === 'review') {
    required(['weekly', 'monthly'].includes(r.cadence), 'レビュー周期が不正です');
    const nextDay = addDays(r.period.endDate, 1);
    required(samePeriod(reviewPeriod(r.cadence, nextDay), r.period), '週次は月曜〜日曜、月次は暦月を指定してください');
    required(['complete', 'provisional'].includes(r.status) && ['findings', 'decision', 'nextAction'].every(k => nonempty(r[k])) && validDay(r.nextReviewDate) && r.nextReviewDate > jst(now), '判断・次の一手・次回日を記録してください');
    const snapshot = history.find(x => x.file === r.snapshot && x.kind === 'snapshot');
    required(snapshot && samePeriod(snapshot.period, r.period), 'レビュー期間と同じスナップショットが必要です');
    const pending = Array.isArray(snapshot.pendingFinalization) ? snapshot.pendingFinalization : [];
    if (pending.length) {
      const until = pending.map(x => x.finalizeDate).sort().at(-1);
      required(r.status === 'provisional' && r.nextReviewDate >= until, `確定前（${until} まで）のスナップショットに基づくレビューは暫定にし、次回日を ${until} 以降にして確定後に訂正してください`);
    }
    required(Array.isArray(r.qualificationsReviewed) && config.qualifications.every(q => r.qualificationsReviewed.includes(q.id)), '重点資格をすべて確認し、欠測も判断に含めてください');
    if (r.status === 'complete') required(config.qualifications.every(q => snapshot.cells.some(c => c.qualification === q.id && c.value !== null && c.coverage === 'complete')), '資格別の計測が不足しています。暫定レビューとして記録してください');
    required(!currentRecords(history, 'review').some(x => x.cadence === r.cadence && samePeriod(x.period, r.period) && x.file !== r.supersedes), '同じ期間のレビューがあります。訂正先を指定してください');
    required(Array.isArray(r.experimentIds) && r.experimentIds.every(x => typeof x === 'string' && x.length > 0 && x.length <= 120), '実験IDが不正です');
  }
  return r;
}
/**
 * Instagram の試行の手入力（K7）。投稿単位は subject = 公開 ID（保存数・再生数）。
 * プロフィール経由の 3 指標は共有リンクの値なので、投稿に割り振らず subject = 指標 id だけを受ける。
 * 欠測は null にし、理由を source に「欠測理由: …」で残す（0 にしない）。
 */
const IG_PROFILE_METRICS = ['igBioSessions', 'igStudyPlanViews', 'igQuizStarts'];
function validateInstagramEntry(r, config) {
  const keys = Object.keys(r.values);
  for (const key of keys.filter(k => IG_PROFILE_METRICS.includes(k))) required(r.subject === key, 'プロフィール経由の値は投稿に割り振れません（subject は指標 id）');
  if (r.channel !== 'instagram' || r.subject === 'aggregate' || config.metrics.some(m => m.id === r.subject)) return;
  const format = /^[a-z0-9-]+\/[a-z0-9-]+\/instagram\.(carousel|reel)$/.exec(r.subject)?.[1];
  required(format, '投稿単位の subject は公開台帳の ID（…/instagram.carousel か .reel）にしてください');
  required(keys.every(k => k === 'igSaves' || (k === 'igReelPlays' && format === 'reel')), 'カルーセルは保存数だけ、リールは保存数と再生数です');
  required(!keys.some(k => r.values[k] === null) || r.source.includes('欠測理由'), '欠測（null）は source に欠測理由を書いてください');
}
export function saveRecord(root, input, now = new Date()) {
  return withLock(root, () => saveUnlocked(root, input, now));
}
function saveUnlocked(root, input, now) {
  const history = records(root), c = direction(root);
  const allowed = ['kind', 'qualification', 'period', 'channel', 'source', 'subject', 'coverage', 'values', 'supersedes', 'metric', 'value', 'direction', 'effectiveDate', 'reviewDate', 'reason', 'snapshot', 'cadence', 'status', 'findings', 'decision', 'nextAction', 'nextReviewDate', 'qualificationsReviewed', 'experimentIds'];
  required(Object.keys(input).every(k => allowed.includes(k)), '未定義の記録項目があります');
  required(input.kind !== 'snapshot', 'スナップショットは専用コマンドで生成してください');
  const r = validateRecord(input, c, history, now);
  if (r.kind === 'review') {
    const experiments = readDataset(root, 'business.experiments').experiments;
    required(r.experimentIds.every(id => experiments.some(e => e.id === id)), '実験台帳にないIDです');
  }
  return appendRecord(root, { ...r, schemaVersion: 1, createdAt: new Date(now).toISOString(), strategyHash: hash(c) });
}
function withLock(root, action) {
  mkdirSync(join(root, RECORDS), { recursive: true });
  const lock = join(root, RECORDS, '.write-lock');
  let fd;
  try { fd = openSync(lock, 'wx'); } catch { throw new Error('別の記録が実行中です。完了後に再試行してください'); }
  try { return action(); } finally { closeSync(fd); unlinkSync(lock); }
}
function appendRecord(root, r) {
  // 記録は追記のみ（immutable）。型（BusinessMeasurement など）を検査してから排他的に作る（dataset-write.mjs）
  const { file } = writeDataset(root, `business.${r.kind}`, r, { values: { ts: r.createdAt.replace(/[:.]/g, '-'), uuid: randomUUID() } });
  return { ...r, file };
}
function latest(root, dir, prefix) {
  if (!existsSync(join(root, dir))) return null;
  const f = readdirSync(join(root, dir)).filter(f => f.startsWith(prefix) && f.endsWith('.json')).sort().at(-1);
  return f ? { data: readJson(root, `${dir}/${f}`), file: `${dir}/${f}` } : null;
}
/** dir 配下で prefix + *.json に一致するファイル全部を名前順（＝日付昇順）で返す。無ければ []。 */
/** データセットの全ファイルを古い順に [{ file, data }] で返す（台帳の id で引く） */
export function latestAll(root, id) {
  return [...datasetFiles(root, id)].sort().map(file => ({ file, data: readJson(root, file) }));
}
/**
 * latestAll() が返す [{file, data}] の各 data[key]（日別行の配列）を date で合流させる。
 * 同じ date が複数 snapshot にあれば、後で処理した snapshot（＝名前順で後＝新しい）を採用する（後勝ち）。
 * 戻り値は date 昇順の配列。
 */
export function unionDaily(snapshots, key = 'daily') {
  const byDate = new Map();
  for (const snap of snapshots ?? []) {
    for (const row of Array.isArray(snap?.data?.[key]) ? snap.data[key] : []) {
      if (row?.date) byDate.set(row.date, row);
    }
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
/** rows（{date,...}[]）が period の全日を含めば complete、欠落があれば partial（欠落日数つき）。 */
export function coverageForPeriod(rows, period) {
  const have = new Set((rows ?? []).map(r => r.date));
  let missingDays = 0;
  for (let d = period.startDate; d <= period.endDate; d = addDays(d, 1)) {
    if (!have.has(d)) missingDays += 1;
  }
  return { coverage: missingDays === 0 ? 'complete' : 'partial', missingDays };
}
export const normalizeNoteTitle = value => String(value ?? '').normalize('NFKC').replace(/[【】｜|\s　・:：?？!！()（）\-—–―〜～「」『』［］\[\]]/g, '').toLowerCase();
export function noteArticleQualification(title, publishedItems = []) {
  const normalized = normalizeNoteTitle(title);
  const published = publishedItems.find(item => normalizeNoteTitle(item.title) === normalized);
  const slug = published?.slug ?? '';
  if (slug.startsWith('技術士総監/') || /総監|総合技術監理/.test(title)) return 'pe-comprehensive-management';
  if (slug.startsWith('RCCM/') || /RCCM/i.test(title)) return 'rccm';
  if (slug.startsWith('技術士建設部門/') || /技術士\s*建設部門|建設部門もくじ/.test(title)) return 'pe-construction';
  if (slug.startsWith('1級・2級土木/')) {
    if (/2級土木/.test(title) && !/1級土木|1級・2級土木|1・2級土木/.test(title)) return null;
    return 'civil-construction-1';
  }
  if (/1級土木|1級・2級土木|1・2級土木/.test(title)) return 'civil-construction-1';
  return null;
}
const sourceFact = (metric, value, period, source, qualification = 'all', coverage = 'complete', note = '') => ({ metric, value, period, source, qualification, coverage, note });
const monthsOf = (period) => [...new Set([period.startDate.slice(0, 7), period.endDate.slice(0, 7)])];
/**
 * note ダッシュボードの月次取得物（台帳の note.referrers / note.articles-pv）→ 事実。期間は取得物の月のまま返し、
 * 週へ按分しない（週次レビューでは「別期間の既存計測」に出る）。月の途中に取得したファイル（「今月」表示）は
 * 取得日までの値なので、期間を取得日で切って partial にする（月全体の値として月次セルへ入れない）。
 * 月末後でも note の確定日（翌月 2 日）より前の取得は確定前の値なので、期間は月のまま partial にする。
 */
export function noteMonthFacts({ traffic, articles = null, publishedItems = [], qualifications = [], trafficPath, articlesPath }) {
  const month = { startDate: traffic?.period?.from, endDate: traffic?.period?.to };
  if (!validDay(month.startDate) || !validDay(month.endDate)) return [];
  const fetchedDay = traffic.fetchedAt ? jst(traffic.fetchedAt) : null;
  const midMonth = fetchedDay !== null && fetchedDay <= month.endDate;
  const period = midMonth ? { startDate: month.startDate, endDate: fetchedDay < month.startDate ? month.startDate : fetchedDay } : month;
  const month7 = month.startDate.slice(0, 7);
  const finalized = fetchedDay !== null && isNoteMonthFinalized(month7, fetchedDay);
  const partialNote = midMonth ? `${fetchedDay} 取得の月途中値（取得日当日は途中まで）。対象月の全期間ではない。`
    : !finalized ? `${fetchedDay ?? '取得日不明'} 取得の確定前の値（note は ${noteSalesFinalizeDate(month7)} に確定）。` : '';
  const coverage = !midMonth && finalized ? 'complete' : 'partial';
  return noteTrafficFacts({ traffic, articles, publishedItems, qualifications, trafficPath, articlesPath, period, coverage, partialNote, scope: '対象月' });
}

/** 指定期間を直接測った値だけを同じ期間の週次セルへ入れる。月次値の按分はしない。 */
export function notePeriodFacts({ traffic, publishedItems = [], qualifications = [], trafficPath }) {
  const period = { startDate: traffic?.period?.from, endDate: traffic?.period?.to };
  if (!validDay(period.startDate) || !validDay(period.endDate) || period.startDate > period.endDate) return [];
  const fetchedDay = traffic.fetchedAt ? jst(traffic.fetchedAt) : null;
  const complete = fetchedDay !== null && fetchedDay > period.endDate;
  return noteTrafficFacts({ traffic, articles: traffic, publishedItems, qualifications, trafficPath, articlesPath: trafficPath, period, coverage: complete ? 'complete' : 'partial', partialNote: complete ? '' : '取得当日を含む確定前の値。', scope: '指定期間' });
}

function noteTrafficFacts({ traffic, articles, publishedItems, qualifications, trafficPath, articlesPath, period, coverage, partialNote, scope }) {
  const facts = [
    sourceFact('notePv', traffic.summary?.pageViews ?? null, period, trafficPath, 'all', coverage, `noteアクセス状況の${scope}全記事。自己閲覧を含む。${partialNote}`),
    sourceFact('noteImpressions', traffic.summary?.impressions ?? null, period, trafficPath, 'all', coverage, `noteアクセス状況の${scope}全記事。PVとは別指標。${partialNote}`),
  ];
  if (!articles) return facts;
  const rows = Array.isArray(articles.rows) ? articles.rows : [];
  const classified = rows.map(row => ({ row, qualification: noteArticleQualification(row.title, publishedItems) }));
  for (const qualification of qualifications) {
    const selected = classified.filter(x => x.qualification === qualification).map(x => x.row);
    const note = `記事別 ${selected.length}/${rows.length} 行を公開台帳とタイトル規則で資格帰属。未帰属記事があるため資格別は部分集計。${partialNote}`;
    facts.push(sourceFact('notePv', selected.reduce((sum, row) => sum + (Number(row.pageViews) || 0), 0), period, articlesPath, qualification, 'partial', note));
    facts.push(sourceFact('noteImpressions', selected.reduce((sum, row) => sum + (Number(row.impressions) || 0), 0), period, articlesPath, qualification, 'partial', note));
  }
  return facts;
}
/**
 * 重点資格への帰属。商品の分類（config/product-lineup.json の rules・salesRules）が正本で、ここに接頭辞の表を持たない。
 * 1 つの資格にだけ属す商品はその資格に帰属し、複数資格にまたがる商品（会員など）・どのルールにも当たらない商品は
 * null（全体にだけ含める）。管理画面の資格別売上（sales-by-qualification.mjs）と同じ判定。
 */
export function lineupQualifier(lineup, focusIds) {
  const focus = new Set(focusIds);
  const only = cells => { const key = qualificationKey(cells); return focus.has(key) ? key : null; };
  return {
    sale: productId => only(classifySale(lineup, productId)),
    book: bookId => only(classifyProduct(lineup.rules?.kindle, bookId)),
  };
}
/**
 * KDP 月次台帳の1か月分 → 事実。母数は catalog のうち対象月末までに LIVE だった本（kdpLiveBookIdsAsOf）。
 * 共有口座の他サイト書籍は書籍別行の bookId で除外し、口座合計は使わない。
 */
export function kdpMonthFacts({ entry, catalogBooks = [], qualificationOf = () => null, qualifications = [], path }) {
  const period = { startDate: entry?.range?.start, endDate: entry?.range?.end };
  if (!validDay(period.startDate) || !validDay(period.endDate)) return [];
  const expectedBookIds = kdpLiveBookIdsAsOf(catalogBooks, period.endDate);
  // 合算は catalog の全冊（後で非公開にした本も、対象月に売れていれば数える）。母数（完全性）は対象月末までの LIVE のみ。
  const known = new Set(catalogBooks.map(book => book.id));
  const books = Array.isArray(entry.books) ? entry.books : [];
  const found = new Set(books.filter(isKdpTargetBook).map(book => book.bookId));
  const matched = expectedBookIds.filter(id => found.has(id)).length;
  const coverage = entry.estimated === false && expectedBookIds.length > 0 && matched === expectedBookIds.length ? 'complete' : 'partial';
  const note = `${entry.estimated ? '推計値' : '確定値'}。doboku-note書籍 ${matched}/${expectedBookIds.length} 冊（対象月末までにLIVE）をcatalogへ紐付け（共有KDP口座の他サイト書籍は除外）。販売額・入金額ではない。`;
  const sum = list => list.reduce((total, book) => total + (Number(book.royalty) || 0), 0);
  const facts = [sourceFact('kdpRoyalty', sum(books.filter(book => isKdpTargetBook(book) && known.has(book.bookId))), period, path, 'all', coverage, `${note} 共有口座全体の合計は使わず、書籍別行を合算。`)];
  for (const qualification of qualifications) {
    const selected = books.filter(book => qualificationOf(book.bookId) === qualification);
    facts.push(sourceFact('kdpRoyalty', sum(selected), period, path, qualification, coverage, `${note} 書籍IDの資格帰属で集計。`));
  }
  return facts;
}
/** A8 の確定額。サイト別レポート（siteSummary）の単月の行だけを足す（monthly は口座横断で他サイトを含むので使わない） */
export function a8MonthFacts({ log, months = [], path }) {
  return months.flatMap(month => {
    const key = month.replace('-', ''), rows = (log?.siteSummary ?? []).filter(r => r.period === `${key}-${key}`);
    if (!rows.length) return [];
    const endDate = `${month}-${String(lastDayOfMonth(month)).padStart(2, '0')}`;
    // 確定は発生月へ遡って入るので、月が明けてからの取得だけを complete にする
    const closed = rows.every(r => jst(r.fetchedAt) > endDate);
    return [sourceFact('a8ConfirmedYen', rows.reduce((sum, r) => sum + (Number(r.revenueYen) || 0), 0), { startDate: `${month}-01`, endDate }, path, 'all', closed ? 'complete' : 'partial', `サイト別レポート ${rows.length} サイトの確定額。発生・未確定は含めない。${closed ? '' : '月の途中の取得で、確定は後から入る。'}`)];
  });
}
/** 'M月D日'（年なし）/'YYYY年M月D日' → YYYY-MM-DD。年なしは取得日から遡る直近の日付。時刻表示・相対表示は null（日付を確定できない）。 */
export function coconalaDmDate(dateText, fetchedDay) {
  const text = String(dateText ?? '').trim();
  const full = /^(\d{4})年(\d{1,2})月(\d{1,2})日$/.exec(text);
  const short = /^(\d{1,2})月(\d{1,2})日$/.exec(text);
  if (!full && !short) return null;
  const [y, m, d] = full ? [Number(full[1]), Number(full[2]), Number(full[3])] : [Number(fetchedDay.slice(0, 4)), Number(short[1]), Number(short[2])];
  const pad = n => String(n).padStart(2, '0');
  let day = `${y}-${pad(m)}-${pad(d)}`;
  if (!validDay(day)) return null;
  if (!full && day > fetchedDay) day = `${y - 1}-${pad(m)}-${pad(d)}`;
  return validDay(day) ? day : null;
}
/**
 * ココナラ購入前相談（DM）。DM 一覧はスレッドの最新日しか持たないので件数は復元できない。確定できるのは
 * 「期間終了後に一覧を全件取得し、運営通知を除く全スレッドの最新日が期間開始より前＝期間中に DM が1通も無い」
 * ときの 0 件だけ。それ以外は null（欠測）と理由を返し、0 にしない。資格別は全体が 0 件のときだけ 0 件。
 */
export function coconalaInquiryFacts({ snapshot, period, qualifications = [], path }) {
  const put = (value, coverage, note) => ['all', ...qualifications].map(q => sourceFact('coconalaInquiries', value, period, path, q, coverage, note));
  const tabOk = snapshot?.status === 'ok' && snapshot.scan?.tabs?.some(t => t.key === 'inquiries' && t.ok);
  const fetchedDay = snapshot?.fetchedAt ? jst(snapshot.fetchedAt) : null;
  if (!tabOk || !fetchedDay) return put(null, 'missing', '問い合わせ(DM)一覧を全件取得できていないため確認できない。');
  if (fetchedDay <= period.endDate) return put(null, 'missing', `DM一覧の取得（${fetchedDay}）が期間終了前のため、期間全体を確認できない。`);
  const threads = (Array.isArray(snapshot.inquiries) ? snapshot.inquiries : []).filter(t => !t.fromStaff && !t.oneWay);
  const dated = threads.map(t => coconalaDmDate(t.dateText, fetchedDay));
  if (dated.some(day => day === null)) return put(null, 'missing', 'DM一覧に日付を確定できない行があるため件数を確定できない。');
  const active = dated.filter(day => day >= period.startDate).length;
  if (active > 0) return put(null, 'missing', `期間開始以降に動きのあるDMスレッドが ${active} 件あり、一覧は最新日しか持たないため期間内の相談件数を確定できない。`);
  return put(0, 'complete', `${fetchedDay} 取得のDM一覧 ${threads.length} スレッド（運営通知除く）の最新日がすべて期間開始より前。期間中の購入前相談は0件。見積り依頼の取り下げ分は含まない。`);
}
/** ココナラ サービス分析（30日ローリング）→ 事実。期間は分析画面の窓のまま返し、週・暦月へ換算しない。 */
export function coconalaViewFacts({ snapshot, path }) {
  const p = snapshot?.period?.services;
  if (!p) return [];
  const period = { startDate: p.startDate ?? p.from, endDate: p.endDate ?? p.to };
  const services = Array.isArray(snapshot.services) ? snapshot.services.filter(s => s.ok !== false) : [];
  const sum = list => list.some(s => !Number.isInteger(s.views)) ? null : list.reduce((total, s) => total + s.views, 0);
  const rolling = 'サービス分析の30日ローリング。週・暦月へ換算しない。';
  const rccm = services.filter(s => s.serviceId?.startsWith('coconala-rccm-'));
  const civil1 = services.filter(s => /(^|-)1kyu(-|$)/.test(s.serviceId ?? ''));
  return [
    sourceFact('coconalaViews', snapshot.totals?.views ?? null, period, path, 'all', 'partial', `サービス分析の全体値。${rolling}`),
    sourceFact('coconalaViews', sum(rccm), period, path, 'rccm', 'partial', `RCCM出品 ${rccm.length} 件の合計。${rolling}`),
    sourceFact('coconalaViews', sum(civil1), period, path, 'civil-construction-1', 'partial', `1級専用出品 ${civil1.length} 件の合計。1・2級共通の出品は資格へ帰属できないため含まない。${rolling}`),
  ];
}
/** Existing source ledgers remain authoritative. No customer details enter the report. */
export function sourceFacts(root, c, period) {
  const facts = [];
  const put = (metric, value, sourcePeriod, file, qualification = 'all', coverage = 'complete', note = '') => facts.push({ metric, value, period: sourcePeriod, source: file, qualification, coverage, note });
  const gaReport = latestReport(root, 'ga4.channel-organic');
  const ga = gaReport && { data: gaReport.data, file: gaReport.ref };
  if (ga && ga.data.meta?.organicOnly && ga.data.meta?.japanOnly) {
    const row = ga.data.rows?.find(r => r.channel === 'Organic Search');
    if (row) put('organicUsers', row.activeUsers, ga.data.meta, ga.file);
  }
  const quizReport = latestReport(root, 'ga4.quiz-funnel');
  const quiz = quizReport && { data: quizReport.data, file: quizReport.ref };
  if (quiz) for (const [event, metric] of [['quiz_start', 'quizStarts'], ['quiz_complete', 'quizCompletions']]) {
    const row = quiz.data.rows?.find(r => r.eventName === event);
    put(metric, row?.eventCount ?? null, quiz.data.meta, quiz.file, 'civil-construction-1', row ? 'complete' : 'partial', '無料演習ツールのみ。イベント欠落は0と確定しない。');
  }
  const noteMonth = period.startDate.slice(0, 7);
  const noteTrafficPath = datasetPath('note.referrers', { month: noteMonth });
  const publishedPath = '.claude/state/note-published.json';
  const publishedItems = existsSync(join(root, publishedPath)) ? readJson(root, publishedPath).items ?? [] : [];
  const qualificationIds = c.qualifications.map(q => q.id);
  // 売上・KDP の資格への帰属は商品の分類（product-lineup.json）を引く（接頭辞の表を business-direction.json に持たない）
  const attribute = lineupQualifier(withSaleProducts(readDataset(root, 'config.product-lineup'), readDatasetIf(root, 'config.products')?.products), qualificationIds);
  // 月次の取得物は月の期間のまま載せる。期間が一致するレビュー（月次）だけがセルに使い、週次は別期間として表示する。
  for (const month of monthsOf(period)) {
    const trafficPath = datasetPath('note.referrers', { month }), articlesPath = datasetPath('note.articles-pv', { month });
    if (!existsSync(join(root, trafficPath))) continue;
    const articles = existsSync(join(root, articlesPath)) ? readJson(root, articlesPath) : null;
    facts.push(...noteMonthFacts({ traffic: readJson(root, trafficPath), articles, publishedItems, qualifications: qualificationIds, trafficPath, articlesPath }));
  }
  const periodTrafficPath = datasetPath('note.traffic-period', { from: period.startDate, to: period.endDate });
  if (existsSync(join(root, periodTrafficPath))) {
    facts.push(...notePeriodFacts({ traffic: readJson(root, periodTrafficPath), publishedItems, qualifications: qualificationIds, trafficPath: periodTrafficPath }));
  }
  const salesPath = datasetPath('note.sales');
  if (existsSync(join(root, salesPath))) {
    const salesLedger = readJson(root, salesPath);
    const sales = salesLedger.sales.filter(s => s.date.slice(0, 10) >= period.startDate && s.date.slice(0, 10) <= period.endDate);
    const totalRevenue = sales.reduce((sum, sale) => sum + (Number(sale.price) || 0), 0);
    const traffic = existsSync(join(root, noteTrafficPath)) ? readJson(root, noteTrafficPath) : null;
    const trafficPeriod = { startDate: traffic?.period?.from, endDate: traffic?.period?.to };
    // 確定日（翌月 2 日）以降に取得した値どうしで照合できたときだけ complete（確定前の一致は偶然の一致として扱わない）
    const salesMonthsFinal = monthsOf(period).every(m => salesLedger.months?.[m]?.finalized === true);
    const trafficFinal = traffic?.fetchedAt ? isNoteMonthFinalized(noteMonth, jst(traffic.fetchedAt)) : false;
    const salesComplete = samePeriod(trafficPeriod, period)
      && salesMonthsFinal && trafficFinal
      && Number.isInteger(traffic?.summary?.salesYen)
      && traffic.summary.salesYen === totalRevenue
      && sales.every(sale => !String(sale.productId ?? '').startsWith('article:unknown-'));
    const salesCoverage = salesComplete ? 'complete' : 'partial';
    const salesNote = salesComplete
      ? `販売履歴 ${sales.length} 件・¥${totalRevenue.toLocaleString()}をnote月次売上表示と照合し一致。productId未解決0件。`
      : `台帳への登録分。note確定後（翌月2日以降）の取得・月次売上表示との一致・productId解決のいずれかが未完のため網羅性は未確認。`;
    for (const qualification of ['all', ...c.qualifications.map(q => q.id)]) {
      const selected = qualification === 'all' ? sales : sales.filter(s => attribute.sale(s.productId) === qualification);
      put('noteSales', selected.length, period, salesPath, qualification, salesCoverage, `${salesNote} 全体には重点資格外・複数資格商品を含む。`);
      put('noteRevenue', selected.reduce((sum, s) => sum + s.price, 0), period, salesPath, qualification, salesCoverage, `${salesNote} 販売額は利益・実受取ではない。`);
    }
  }
  const kdpPath = datasetPath('kdp.royalties');
  if (existsSync(join(root, kdpPath))) {
    const ledger = readJson(root, kdpPath);
    const catalogBooks = loadKindleCatalogIfPresent(root);
    const months = monthsOf(period);
    for (const entry of Object.values(ledger.months ?? {}).filter(row => months.includes(String(row?.range?.start ?? '').slice(0, 7)))) {
      facts.push(...kdpMonthFacts({ entry, catalogBooks, qualificationOf: attribute.book, qualifications: qualificationIds, path: kdpPath }));
    }
  }
  const cocoOrdersPath = datasetPath('coconala.orders-snapshot');
  const cocoLogPath = datasetPath('coconala.orders');
  if (existsSync(join(root, cocoOrdersPath))) {
    const snapshot = readJson(root, cocoOrdersPath);
    const orders = (snapshot.orders ?? []).filter(order => order.soldOn >= period.startDate && order.soldOn <= period.endDate);
    const log = existsSync(join(root, cocoLogPath)) ? readJson(root, cocoLogPath).orders ?? [] : [];
    const logByRoom = new Map(log.map(order => [String(order.talkroomId), order]));
    const fullScan = snapshot.status === 'ok' && snapshot.scan?.tabsOk === snapshot.scan?.tabsTotal && snapshot.scan?.tabsTotal > 0;
    const mapped = orders.every(order => Number.isInteger(order.priceYen) && order.priceYen >= 0 && logByRoom.has(String(order.talkroomId)));
    // 取得が期間末より前なら、その後の受注を知らない。取得日が期間末の翌日以降のときだけ complete にする
    const fetchedAfterPeriod = Boolean(snapshot.fetchedAt) && jst(snapshot.fetchedAt) > period.endDate;
    const coverage = fullScan && mapped && fetchedAfterPeriod ? 'complete' : 'partial';
    const sourcePeriod = period;
    const note = `取引管理 ${snapshot.scan?.tabsOk ?? 0}/${snapshot.scan?.tabsTotal ?? 0} タブ・対象月 ${orders.length} 件を受注の記録へ突合。キャンセルは除外。${fetchedAfterPeriod ? '' : `取得 ${snapshot.fetchedAt ? jst(snapshot.fetchedAt) : '不明'} は期間末より前で、その後の受注は含まない。`}`;
    put('coconalaOrders', orders.length, sourcePeriod, cocoOrdersPath, 'all', coverage, note);
    put('coconalaRevenue', orders.reduce((sum, order) => sum + (Number(order.priceYen) || 0), 0), sourcePeriod, cocoOrdersPath, 'all', coverage, `${note} 手数料控除前。`);
    for (const qualification of c.qualifications.map(q => q.id)) {
      const selected = orders.filter(order => {
        const logged = logByRoom.get(String(order.talkroomId));
        if (!logged) return false;
        if (logged.serviceId?.startsWith('coconala-rccm-')) return qualification === 'rccm';
        return qualification === 'civil-construction-1' && logged.grade === 1;
      });
      put('coconalaOrders', selected.length, sourcePeriod, cocoOrdersPath, qualification, coverage, `${note} serviceIdと級で資格帰属。`);
      put('coconalaRevenue', selected.reduce((sum, order) => sum + (Number(order.priceYen) || 0), 0), sourcePeriod, cocoOrdersPath, qualification, coverage, `${note} serviceIdと級で資格帰属。手数料控除前。`);
    }
  }
  const igSnapshots = latestAll(root, 'instagram.insights');
  if (igSnapshots.length > 0) {
    const igDaily = unionDaily(igSnapshots, 'daily').filter(r => r.date >= period.startDate && r.date <= period.endDate);
    const { coverage: igCoverage } = coverageForPeriod(igDaily, period);
    const igFile = igSnapshots.at(-1).file;
    const igReach = igDaily.reduce((sum, row) => sum + (Number(row.reach) || 0), 0);
    put('igReach', igReach, period, igFile, 'all', igCoverage, 'アカウント日次リーチの合計（延べ）。ユニークではない。');
    const followersCount = igSnapshots.at(-1).data?.account?.followersCount;
    put('igFollowers', Number.isFinite(followersCount) ? followersCount : null, period, igFile, 'all', 'complete', '期間末時点のストック。');
  }
  const cfSnapshots = latestAll(root, 'cloudflare.zone');
  if (cfSnapshots.length > 0) {
    const cfDaily = unionDaily(cfSnapshots, 'daily').filter(r => r.date >= period.startDate && r.date <= period.endDate);
    const { coverage: cfCoverage } = coverageForPeriod(cfDaily, period);
    const cfFile = cfSnapshots.at(-1).file;
    const cfNote = 'Cloudflare edge 集計・bot を含む・GA4 と一致しない。GA4 の bot 疑義の突合用。';
    put('cfRequestsJp', cfDaily.reduce((sum, row) => sum + (Number(row.jp?.requests) || 0), 0), period, cfFile, 'all', cfCoverage, cfNote);
    put('cfRequestsOther', cfDaily.reduce((sum, row) => sum + (Number(row.other?.requests) || 0), 0), period, cfFile, 'all', cfCoverage, cfNote);
  }
  const cocoPath = datasetPath('coconala.analytics');
  if (existsSync(join(root, cocoPath))) facts.push(...coconalaViewFacts({ snapshot: readJson(root, cocoPath), path: cocoPath }));
  // 評価の数はストック。期間末以前の最新の値を、期間内ならその期間の値として、前後なら観測日の値として出す（按分しない）
  const profile = readDatasetIf(root, 'coconala.seller-profile');
  if (profile) {
    const rows = [...profile.rows].sort((a, b) => a.date.localeCompare(b.date));
    const inPeriod = rows.filter((r) => r.date <= period.endDate).at(-1);
    if (inPeriod && inPeriod.date >= period.startDate) put('coconalaReviews', inPeriod.ratingCount, period, datasetPath('coconala.seller-profile'), 'all', 'complete', `公開プロフィールの ${inPeriod.date} の値。`);
    else if (rows.length) { const last = rows.at(-1); put('coconalaReviews', last.ratingCount, { startDate: last.date, endDate: last.date }, datasetPath('coconala.seller-profile'), 'all', 'complete', `公開プロフィールの ${last.date} の値。`); }
  }
  if (existsSync(join(root, cocoOrdersPath))) facts.push(...coconalaInquiryFacts({ snapshot: readJson(root, cocoOrdersPath), period, qualifications: qualificationIds, path: cocoOrdersPath }));
  const a8Log = readDatasetIf(root, 'a8.report-log');
  if (a8Log) facts.push(...a8MonthFacts({ log: a8Log, months: monthsOf(period), path: datasetPath('a8.report-log') }));
  // 取得元（dataSource）を持つ指標で上で載せていないものは、metric-status と同じ読み方で載せる。期間は取得元の集計窓のままなので、週・暦月のセルには別期間として出る。
  // 該当の行が無いとき（rows 0）は 0 と読まないので載せない
  for (const metric of c.metrics) {
    if (!metric.dataSource || facts.some(f => f.metric === metric.id)) continue;
    const e = evidenceOf(root, metric.dataSource);
    if (e?.rows > 0 && e.value != null && validDay(e.period?.startDate) && validDay(e.period?.endDate)) put(metric.id, e.value, e.period, e.ref, 'all', 'partial', '取得元の集計窓の値。週・暦月へ換算しない。');
  }
  return facts;
}
export function buildReport(root, period = reviewPeriod('weekly'), now = new Date()) {
  const c = direction(root), history = records(root);
  required(validDay(period.startDate) && validDay(period.endDate) && period.startDate <= period.endDate && period.endDate < jst(now), '完了した計測期間を指定してください');
  const observations = currentRecords(history, 'measurement');
  const sources = sourceFacts(root, c, period);
  const cells = ['all', ...c.qualifications.map(q => q.id)].flatMap(qualification => c.metrics.map(metric => {
    const applicable = !metric.appliesTo || metric.appliesTo.includes(qualification);
    if (!applicable) return { qualification, metric: metric.id, value: null, coverage: 'not-applicable', source: null, note: 'この資格では現在この指標を運用対象にしていません。', target: null, applicable: false };
    const measured = observations.find(r => r.qualification === qualification && (r.subject === 'aggregate' || r.subject === metric.id) && samePeriod(r.period, period) && Object.hasOwn(r.values, metric.id));
    const auto = sources.find(r => r.qualification === qualification && r.metric === metric.id && samePeriod(r.period, period));
    const fact = measured ? { value: measured.values[metric.id], source: measured.file, coverage: measured.coverage, note: measured.source } : auto;
    const target = applicableTarget(history, qualification, metric.id, period.startDate);
    const elsewhere = [...new Set(sources.filter(r => r.qualification === qualification && r.metric === metric.id && r.value != null && !samePeriod(r.period, period)).map(r => `${r.period.startDate}〜${r.period.endDate}`))];
    const missingNote = elsewhere.length ? `この期間の集計はありません。${elsewhere.join('・')} の値は別期間の既存計測に表示し、この期間へ按分・換算しません。` : 'この資格・指標・期間の集計は未取得です。';
    // 欠測の理由（管理画面が「—」の代わりに出す）: 取得元は読めたが値を確定できない／別の期間の値しか無い／誰が値を入れる指標か
    const coverage = fact?.coverage ?? 'missing';
    const gap = coverage !== 'missing' ? {} : { gap: fact ? 'undetermined' : elsewhere.length ? 'other-period' : metric.supply };
    return { qualification, metric: metric.id, value: fact?.value ?? null, coverage, source: fact?.source ?? null, note: fact?.note ?? missingNote, target: target?.value ?? null, applicable: true, ...gap };
  }));
  const reviews = currentRecords(history, 'review');
  const due = ['weekly', 'monthly'].map(cadence => {
    const p = reviewPeriod(cadence, jst(now)), existing = reviews.find(r => r.cadence === cadence && samePeriod(r.period, p));
    return { cadence, period: p, record: existing?.file ?? null, due: !existing || existing.nextReviewDate <= jst(now), status: existing?.status ?? 'missing' };
  });
  const experiments = readDataset(root, 'business.experiments').experiments.filter(e => ['running','measuring'].includes(e.status) || e.watchStatus === 'pending-deploy').map(e => ({ id: e.id, title: e.title, status: e.status, nextReviewDate: e.next_check_date ?? null, overdue: e.next_check_date && e.next_check_date <= jst(now) }));
  const operatingBalance = ['all', ...c.qualifications.map(q => q.id)].map(qualification => {
    const receipts = cells.find(x => x.qualification === qualification && x.metric === 'netReceipts'), costs = cells.find(x => x.qualification === qualification && x.metric === 'costYen');
    return { qualification, value: receipts.coverage === 'complete' && costs.coverage === 'complete' && receipts.value != null && costs.value != null ? receipts.value - costs.value : null };
  });
  const followups = reviews.filter(r => r.status === 'provisional' && r.nextReviewDate <= jst(now));
  const seenTargets = new Set();
  const targetsDue = currentRecords(history, 'target').filter(t => { const key = `${t.qualification}:${t.metric}`; if (seenTargets.has(key)) return false; seenTargets.add(key); return t.reviewDate <= jst(now); });
  return { schemaVersion: 1, followups, targetsDue, operatingBalance, strategy: c, strategyHash: hash(c), period, cells, due, reviews, experiments, observations, sources, generatedAt: new Date(now).toISOString() };
}
export function snapshot(root, period, now = new Date()) {
  return withLock(root, () => snapshotUnlocked(root, period, now));
}
function snapshotUnlocked(root, period, now) {
  const report = buildReport(root, period, now);
  // note が確定前の月を含むスナップショットは、確定後に取り直す前提の暫定物として印を付ける（レビューは暫定にしかできない）
  const pendingFinalization = noteMonthsPendingFinalization(period, jst(now));
  // 直前の同じ期間のスナップショットと方針・集計・確定待ちが同じなら新しい記録を作らず、直前のものを返す
  // （週次の自動実行が createdAt だけ違う同一内容を積んでいた。27 本中 10 本）
  const previous = currentRecords(records(root), 'snapshot').find(r => samePeriod(r.period, period));
  if (previous && previous.strategyHash === report.strategyHash && isDeepStrictEqual(previous.cells, JSON.parse(JSON.stringify(report.cells))) && isDeepStrictEqual(previous.pendingFinalization ?? [], pendingFinalization)) return { ...previous, unchanged: true };
  const sources = [...new Set(report.cells.map(c => c.source).filter(Boolean))].map(file => ({ file, sha256: createHash('sha256').update(readFileSync(join(root, file.split('#')[0]))).digest('hex') }));
  return appendRecord(root, { kind: 'snapshot', qualification: 'all', schemaVersion: 1, period, createdAt: new Date(now).toISOString(), strategyHash: report.strategyHash, strategy: report.strategy, cells: report.cells, sources, ...(pendingFinalization.length ? { pendingFinalization } : {}) });
}
export function assertLocalWrite(request) {
  const url = new URL(request.url), origin = request.headers.get('origin');
  const host = new URL(`http://${request.headers.get('host') ?? 'invalid'}`);
  required(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && ['127.0.0.1', 'localhost', '[::1]'].includes(host.hostname) && host.port === url.port && origin === host.origin, 'ローカルの同一オリジンから記録してください');
  required(request.headers.get('content-type')?.startsWith('application/json') && Number(request.headers.get('content-length') ?? 0) <= 32768, 'JSONは32KB以内にしてください');
}
