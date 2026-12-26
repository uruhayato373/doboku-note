/**
 * content-lifecycle.mjs — 全チャネル共通の「コンテンツ ライフサイクル ステージ」語彙と写像。
 *
 * 目的: チャネルごとに別々の状態語彙（video の statusEnum 11 値、coconala の listed/paused、
 *   kindle の live/in_review、X の台帳の scheduled/published …）を、**企画 → 下書き → 公開**の
 *   共通の物差しへ写像して横断で数えられるようにする。
 *
 * 設計の芯（.claude/knowledge/reference/content-lifecycle.md が人間向け真実源）:
 *   1. **各チャネルのネイティブ状態が真実源**。ここは写像するだけで、状態を書き換えない・
 *      第2の状態台帳を作らない。
 *   2. 写像は**データだけで決まる純関数**として repo 共有の ESM に置く。admin（React）へ
 *      判定ロジックを再実装しない（video-content-policy §10 の一般化）。
 *   3. **未知の値を黙って published 側へ寄せない**。写像できない値は `null` を返し、
 *      呼び手が「不明」として可視化する（CLAUDE.md §9「検査ゼロを PASS と呼ばない」の同型）。
 */

/** 共通ステージ（順序＝ライフサイクルの進行順。UI の列順もこれに従う） */
export const STAGES = ['planned', 'draft', 'review', 'scheduled', 'published', 'retired'];

/** 表示ラベル（admin・CLI 共通） */
export const STAGE_LABELS = {
  planned: '企画',
  draft: '下書き',
  review: 'レビュー',
  scheduled: '予約',
  published: '公開',
  retired: '停止',
};

export const STAGE_DESCRIPTIONS = {
  planned: '企画のみ（本文の実体がまだ無い）',
  draft: '実体はあるが非公開',
  review: 'QA・承認・審査の待ち',
  scheduled: '公開日時が決まっていて公開待ち',
  published: '公開中',
  retired: '停止・アーカイブ・休止',
};

/**
 * 空のカウンタ（全ステージ 0）。`unknown` は写像不能の受け皿で STAGES には含めない。
 * @returns {Record<string, number>}
 */
export function emptyCounts() {
  /** @type {Record<string, number>} */
  const c = {};
  for (const s of STAGES) c[s] = 0;
  c.unknown = 0;
  return c;
}

/**
 * counts へ 1 件加算する（stage が null なら unknown へ）
 * @param {Record<string, number>} counts
 * @param {string|null} stage
 */
export function tally(counts, stage) {
  const key = stage && STAGES.includes(stage) ? stage : 'unknown';
  counts[key] += 1;
  return counts;
}

// ─── チャネル別 写像 ───────────────────────────────────────
// 各関数は「そのチャネルのネイティブ状態 → 共通ステージ」。未知は null。

/**
 * 動画パック（DN-0110）。真実源 コンテンツ台帳（content/registry）の status。語彙は config/video-content.json の statusEnum。
 * @param status ネイティブ status
 * @param hasBody script.md / storyboard.json の実体があるか（draft を planned と区別する）
 */
export function videoStatusToStage(status, hasBody = true) {
  switch (status) {
    case 'draft':
      // 企画だけ（manifest のみ）と、台本を書き始めた下書きを分ける。
      return hasBody ? 'draft' : 'planned';
    case 'qa_blocked':
      return 'draft';
    case 'qa_passed':
    case 'approved':
      return 'review';
    case 'rendered':
    case 'uploaded_private':
    case 'scheduled':
      return 'scheduled';
    case 'published':
    case 'measured':
    case 'refresh_due':
      return 'published';
    case 'failed':
      return 'draft';
    case 'stopped':
      return 'retired';
    default:
      return null;
  }
}

/**
 * サイト記事（content/site の frontmatter published）。統合済み 301 は retired。
 * @param {{ published: boolean, redirected?: boolean }} doc
 * @returns {string}
 */
export function siteDocToStage({ published, redirected = false }) {
  if (redirected) return 'retired';
  return published ? 'published' : 'draft';
}

/**
 * note 記事・マガジン（note-magazines.ts の published / repo にあるだけの原稿）
 * 販売を終えた商品（retiredAt）は、published の値にかかわらず retired。
 * @param {{ published: boolean, hasLiveUrl?: boolean|null, retiredAt?: string|null }} item
 * @returns {string}
 */
export function noteToStage({ published, hasLiveUrl = null, retiredAt = null }) {
  if (retiredAt) return 'retired';
  if (published) return 'published';
  // 未公開でも noteUrl が入っているものは公開手前（下書き作成済み）と読む
  return hasLiveUrl ? 'review' : 'draft';
}

/**
 * ココナラ出品（src/lib/coconala-services.ts）。paused は pauseReason で意味が分かれる。
 * @param {string} status
 * @param {string|null} [pauseReason]
 * @returns {string|null}
 */
export function coconalaStatusToStage(status, pauseReason = null) {
  switch (status) {
    case 'draft':
      return 'draft';
    case 'listed':
      return 'published';
    case 'paused':
      // absence（不在で一時休止）は戻す前提＝予約待ちに近い。retired（恒久廃止）は停止。
      return pauseReason === 'absence' ? 'scheduled' : 'retired';
    case 'archived':
      return 'retired';
    default:
      return null;
  }
}

/** Kindle（config/products.json の書籍の行・loadKindleCatalog） */
export function kindleStatusToStage(status) {
  switch (status) {
    case 'draft':
      return 'draft';
    // catalog.json の schema: ready=制作完了・提出待ち（運営者の出版承認を待つ）→ review。
    // 2026-09-17 の h-01 で初出。写像が無いと lifecycle 集計が unknown に落ちる。
    case 'ready':
    case 'in_review':
      return 'review';
    case 'live':
      return 'published';
    case 'unpublished':
      return 'retired';
    default:
      return null;
  }
}

/**
 * Instagram パック。公開の実体は posted.json の有無（ネイティブな status 文字列は無い）。
 * 呼び手は「投稿済みを示す何か（オブジェクトでも畳んだ文字列でも）」を posted に渡す。
 * @param {{ posted?: unknown, scheduled?: boolean }} pack
 * @returns {string}
 */
export function igPackToStage({ posted, scheduled = false }) {
  if (posted) return 'published';
  if (scheduled) return 'scheduled';
  return 'draft';
}

/**
 * 状態の細目（共通ステージは変えず、同じステージに入るネイティブ状態を画面で見分けるための補助ラベル）。
 * Kindle の ready（出品できる・運営者の承認待ち）と in_review（KDP の審査中）はどちらも review、
 * ココナラの paused は理由（不在の一時休止 / 廃止）で意味が分かれる。細目の無い状態は null。
 * attention は「人が動く番」の行（下書きのまま・承認待ち・理由の無い休止）。
 * @param {string} channel
 * @param {string} status ネイティブ status
 * @param {string|null} [pauseReason]
 * @returns {{ key: string, label: string, attention: boolean }|null}
 */
export function stageDetail(channel, status, pauseReason = null) {
  if (channel === 'kindle') {
    if (status === 'ready') return { key: 'approval', label: '承認待ち', attention: true };
    if (status === 'in_review') return { key: 'in_review', label: '審査中', attention: false };
    return null;
  }
  if (channel === 'coconala') {
    if (status === 'draft') return { key: 'draft', label: '下書き', attention: true };
    if (status === 'paused') {
      if (pauseReason === 'absence') return { key: 'paused', label: '休止（不在）', attention: false };
      if (pauseReason === 'retired') return { key: 'retired', label: '廃止', attention: false };
      return { key: 'paused', label: '休止（理由なし）', attention: true };
    }
    if (status === 'archived') return { key: 'retired', label: '廃止', attention: false };
    return null;
  }
  return null;
}
