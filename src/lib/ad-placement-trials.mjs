/**
 * AdSense の位置の比較（C1 右の欄・C2 総監の択一・C3 記事末・C4 資格トップの一覧）の割付。依存ゼロ（ビルド・テスト・集計が同じ判定を読む）。
 * すべて enabled: false。無効の間は、描画・枠の数・要求のどれも変わらない。
 *
 * - 割付は URL ごとに固定（slug のハッシュ）。訪問者ごとに出し分けないので、再訪や再読み込みで枠が変わらない。
 * - 対象が 1〜2 ページの案（C2・C4）は片側に分けられない。期間を分けて前後で比べる（assignment: 'sequential'）。
 * - 同時に有効にしてよいのは、同じページを取り合わない案だけ。取り合うページは変更しない（adTrialArm が null を返し、テストが止める）。
 * - 2 つの群は始める前から値が違う（収益・教材の案内のクリックとも）。始めた後の群どうしを直接比べず、開始前 28 日の差を引いた差で判定する
 *   （`npm run report-ad-revenue-breakdown -- --trial <案>` を開始前と開始後の 28 日で取る。stop の「対照より」も同じ）。
 * - 始める条件・止める条件・戻し方は各案の start・stop・revert。始めるときは実験台帳（nsm-experiment）へ登録してから enabled を true にする。
 *   戻すときは false にして配信するだけでよい（保存する状態は無い）。
 * - 手元の見比べ: 開発サーバーだけ `DN_AD_TRIAL_PREVIEW=rail-first npm run dev`（対象の全ページを変更案で描く）。本番ビルドでは読まない。
 */

/** 記事の slug・分類。live は試験日・合格発表日の当日ページ */
/** @typedef {{ slug: string, category?: string|null|undefined, docGroup?: string|undefined, career?: boolean, live?: boolean, h2Count?: number, bodyLength?: number }} AdTrialPage */

/** 2026-12-26 の改修で導線・本文を変えたページ。右の欄の比較に、本文の変更の効果を混ぜない */
export const PAGES_CHANGED_WITH_TRIAL = [
  'civil-practice-service-commencement', 'civil-practice-construction-inspection-types', 'civil-practice-reading-civil-drawings', 'civil-practice-river-area-permits',
  'civil-practice-trench-excavation-safety', 'civil-practice-asphalt-pavement-control',
  'civil-construction-1-textbook-scraper', 'civil-construction-1-textbook-safety-scaffolding',
  'concrete-engineer-guide-difference-chief', 'concrete-engineer-guide-eligibility-2026', 'concrete-engineer-guide-overview', 'concrete-engineer-guide-study-plan',
  'pe-comprehensive-management-keyword-2026',
];
const LIVE_SLUG = /-(?:guide-)?r\d{2}-(?:[a-z]+-)?answers$/;
export const isLiveAnswerPage = (/** @type {string} */ slug) => LIVE_SLUG.test(slug);

/** 総監の択一 40 問は 8 問ずつ 5 つの管理に分かれる。本文の中ほどに近い順 */
const GROUP_ENDS = [16, 24, 8];
const LONG_GUIDE_CHARS = 8000;

export const AD_TRIALS = {
  'rail-first': {
    id: 'C1', enabled: false, assignment: 'page',
    title: '右の欄の 1 組目の広告を、短い目次の直後へ上げる（枠の数は変えない）',
    /** @param {AdTrialPage} p */
    includes: (p) => ['guide', 'textbook', 'keyword', 'pillar'].includes(p.docGroup ?? '') && !p.career && !p.live && !isLiveAnswerPage(p.slug)
      && (p.h2Count ?? 0) >= 3 && (p.h2Count ?? 0) <= 12 && !PAGES_CHANGED_WITH_TRIAL.includes(p.slug),
    start: '2027-01-07 以降。EXP-066・EXP-071 の判定が記録済みで、位置別の 3 ユニットで現在の位置の基準を 28 日取った後',
    stop: '記事の読み進め・教材と転職の送客のどれかが対照より 20% 以上低い状態が 14 日続く、または PC の CLS 75 パーセンタイルが 0.1 を超える',
    revert: 'enabled を false にして配信する',
  },
  'exam-group-end': {
    id: 'C2', enabled: false, assignment: 'sequential',
    title: '総監の択一 R5・R6 で、8 問の区切りの解説の後に 1 枠だけ置く',
    /** @param {AdTrialPage} p */
    includes: (p) => /^pe-comprehensive-management-r0[56]-primary$/.test(p.slug),
    start: '同意・遮断・未配信・到達の切り分けで、枠に届いているのに広告が無いと分かったとき。自動広告のページ内広告がこの位置に出ていないことも確かめる',
    stop: '次の問題への到達か 40 問目の到達が開始前 28 日より 10% 以上低い、または番号の移動・解説の開閉で広告に重なりが出る',
    revert: 'enabled を false にして配信する',
  },
  'guide-end': {
    id: 'C3', enabled: false, assignment: 'page',
    title: '長いガイドの記事末の広告を、著者情報の後ろから前へ移す（枠の数は変えない）',
    /** @param {AdTrialPage} p */
    includes: (p) => p.docGroup === 'guide' && p.category !== 'civil-practice' && !p.career && !p.live && !isLiveAnswerPage(p.slug) && (p.bodyLength ?? 0) >= LONG_GUIDE_CHARS,
    start: 'C1 の判定が済んだ後（ガイドの同じページを使う）',
    stop: '記事末の内部リンクのクリック率が対照より 20% 以上低い状態が 14 日続く、または CLS 75 パーセンタイルが 0.1 を超える',
    revert: 'enabled を false にして配信する',
  },
  'category-feed': {
    id: 'C4', enabled: false, assignment: 'sequential',
    title: '1級土木のトップの一覧の広告を、3 枠から最初の 1 枠だけにする',
    /** @param {AdTrialPage} p */
    includes: (p) => p.slug === 'category:civil-construction-1',
    start: 'C1・C3 と期間を重ねずに始められ、変更前 28 日の「一覧から記事へ進んだ割合」を記録した後',
    stop: '一覧から記事へ進む割合が変更前より下がり、かつ訪問あたりの広告収益も下がった状態が 28 日続く',
    revert: 'enabled を false にして配信する',
  },
};

/** @typedef {keyof typeof AD_TRIALS} AdTrialKey */
export const AD_TRIAL_KEYS = /** @type {AdTrialKey[]} */ (Object.keys(AD_TRIALS));

/** slug を 0〜1 の間へ均等に散らす（FNV-1a）。案ごとに分け方を変えるため、案の id を混ぜる */
function hashRatio(/** @type {string} */ text) {
  let h = 0x811c9dc5;
  for (const ch of text) { h ^= ch.codePointAt(0) ?? 0; h = Math.imul(h, 0x01000193) >>> 0; }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  return (h >>> 0) / 0x1_0000_0000;
}

/** 開発サーバーでだけ見る変更案。本番ビルド（NODE_ENV=production）では常に null */
export function previewTrial(env = globalThis.process?.env ?? {}) {
  const key = env.NODE_ENV === 'production' ? undefined : env.DN_AD_TRIAL_PREVIEW;
  return AD_TRIAL_KEYS.find((k) => k === key) ?? null;
}

/**
 * このページをこの案で描くか。control=現在の表示 / change=変更案 / null=対象外・無効・ほかの案と取り合い
 * @param {AdTrialKey} key
 * @param {AdTrialPage} page
 * @param {{ enabled?: readonly string[], preview?: string|null }} [options]
 * @returns {'control'|'change'|null}
 */
export function adTrialArm(key, page, { enabled = AD_TRIAL_KEYS.filter((k) => AD_TRIALS[k].enabled), preview = previewTrial() } = {}) {
  const trial = AD_TRIALS[key];
  if (!trial?.includes(page)) return null;
  if (preview === key) return 'change';
  if (!enabled.includes(key) || enabled.some((k) => k !== key && AD_TRIALS[/** @type {AdTrialKey} */ (k)].includes(page))) return null;
  return trial.assignment === 'sequential' || hashRatio(`${trial.id}:${page.slug}`) < 0.5 ? 'change' : 'control';
}

/**
 * 問題の区切り（8・16・24 問目の解説の後）のうち、ほかの枠と隣り合わない位置を 1 つ返す。rehypeMidCta の位置（n 番目の H2 の区画の末尾）。
 * 見出しが 1 問目から順に並んでいないページでは区切りを決められないので null（枠を置かない）。
 * @param {readonly { level: number, text: string }[]} headings
 * @param {readonly number[]} [used]
 */
export function examGroupEndPosition(headings, used = []) {
  const h2 = headings.filter((h) => h.level === 2);
  const isQuestion = (/** @type {number} */ n) => new RegExp(`^Ⅰ-1-${n}$`).test(h2[n - 1]?.text.trim() ?? '');
  for (const end of GROUP_ENDS) {
    if (isQuestion(1) && isQuestion(end) && isQuestion(end + 1) && !used.some((n) => Math.abs(n - (end - 1)) <= 1)) return end - 1;
  }
  return null;
}
