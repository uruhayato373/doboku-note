/**
 * AdSense の位置の 4 案（C1 右の欄・C2 総監の択一・C3 記事末・C4 資格トップの一覧）の対象。依存ゼロ（ビルド・テスト・集計が同じ判定を読む）。
 * 2026-12-26 運営者判断: 半分に分けた比較はせず、対象の全ページへ出す（比較は一度も始めていないので、割付の履歴は無い）。
 *
 * - 1 ページで動く案は 1 つだけ。C1 と C3 の対象が重なるページは C3 を出す（yieldsTo）。譲る先を戻すと、C1 が代わりに効く。
 * - 戻すときは、その案の enabled を false にして配信するだけでよい（案どうしは独立・保存する状態は無い）。戻す目安は stop。
 * - 手元の見比べ: 戻した案も、開発サーバーだけ `DN_AD_TRIAL_PREVIEW=rail-first npm run dev` で描ける。本番ビルドでは読まない。
 */

/** 記事の slug・分類。live は試験日・合格発表日の当日ページ */
/** @typedef {{ slug: string, category?: string|null|undefined, docGroup?: string|undefined, career?: boolean, live?: boolean, h2Count?: number, bodyLength?: number }} AdTrialPage */
/** @typedef {'rail-first'|'exam-group-end'|'guide-end'|'category-feed'} AdTrialKey */
/** @typedef {{ id: string, enabled: boolean, yieldsTo?: AdTrialKey, title: string, includes: (page: AdTrialPage) => boolean, stop: string }} AdTrial */

const LIVE_SLUG = /-(?:guide-)?r\d{2}-(?:[a-z]+-)?answers$/;
export const isLiveAnswerPage = (/** @type {string} */ slug) => LIVE_SLUG.test(slug);

/** 総監の択一 40 問は 8 問ずつ 5 つの管理に分かれる。本文の中ほどに近い順 */
const GROUP_ENDS = [16, 24, 8];
const LONG_GUIDE_CHARS = 8000;

/** @type {Record<AdTrialKey, AdTrial>} */
export const AD_TRIALS = {
  'rail-first': {
    id: 'C1', enabled: true, yieldsTo: 'guide-end',
    title: '右の欄の 1 組目の広告を、短い目次の直後へ上げる（枠の数は変えない）',
    includes: (p) => ['guide', 'textbook', 'keyword', 'pillar'].includes(p.docGroup ?? '') && !p.career && !p.live && !isLiveAnswerPage(p.slug)
      && (p.h2Count ?? 0) >= 3 && (p.h2Count ?? 0) <= 12,
    stop: '記事の読み進め・教材と転職の送客が大きく下がる、または PC の CLS 75 パーセンタイルが 0.1 を超える',
  },
  'exam-group-end': {
    id: 'C2', enabled: true,
    title: '総監の択一 R5・R6 で、8 問の区切りの解説の後に 1 枠だけ置く',
    includes: (p) => /^pe-comprehensive-management-r0[56]-primary$/.test(p.slug),
    stop: '次の問題や 40 問目への到達が大きく下がる、または番号の移動・解説の開閉で広告に重なりが出る',
  },
  'guide-end': {
    id: 'C3', enabled: true,
    title: '長いガイドの記事末の広告を、著者情報の後ろから前へ移す（枠の数は変えない）',
    includes: (p) => p.docGroup === 'guide' && p.category !== 'civil-practice' && !p.career && !p.live && !isLiveAnswerPage(p.slug) && (p.bodyLength ?? 0) >= LONG_GUIDE_CHARS,
    stop: '記事末の内部リンクのクリック率が大きく下がる、または CLS 75 パーセンタイルが 0.1 を超える',
  },
  'category-feed': {
    id: 'C4', enabled: true,
    title: '1級土木のトップの一覧の広告を、3 枠から最初の 1 枠だけにする',
    includes: (p) => p.slug === 'category:civil-construction-1',
    stop: '一覧から記事へ進む割合と、訪問あたりの広告収益がともに下がる',
  },
};

export const AD_TRIAL_KEYS = /** @type {AdTrialKey[]} */ (Object.keys(AD_TRIALS));

/** 開発サーバーでだけ見る案。本番ビルド（NODE_ENV=production）では常に null */
export function previewTrial(env = globalThis.process?.env ?? {}) {
  const key = env.NODE_ENV === 'production' ? undefined : env.DN_AD_TRIAL_PREVIEW;
  return AD_TRIAL_KEYS.find((k) => k === key) ?? null;
}

/**
 * このページをこの案の位置で描くか。本番の描画と収益の集計が同じこの関数を読む。
 * @param {AdTrialKey} key
 * @param {AdTrialPage} page
 * @param {{ enabled?: readonly string[], preview?: string|null }} [options]
 */
export function usesAdPlacement(key, page, { enabled = AD_TRIAL_KEYS.filter((k) => AD_TRIALS[k].enabled), preview = previewTrial() } = {}) {
  const { includes, yieldsTo } = AD_TRIALS[key];
  if (!includes(page)) return false;
  if (preview) return preview === key;
  return enabled.includes(key) && !(yieldsTo && enabled.includes(yieldsTo) && AD_TRIALS[yieldsTo].includes(page));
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
