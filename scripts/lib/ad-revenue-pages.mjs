/**
 * ad-revenue-pages.mjs — ページ別の広告収益を、訪問・読み進めと並べて「手入れするページ」の候補にする（純関数）
 * 読み手: scripts/reports/report-ad-revenue-pages.mjs・tests/ad-revenue-pages.test.mjs。
 * 比べてよい条件を満たさないときは候補を返さない:
 *   - 収益の窓が GA4 と AdSense のリンク（2026-11-23）より前にかかる・28 日でない・件数で打ち切られている
 *   - 訪問の窓が収益の窓と違う
 * 解答速報は試験日の前後だけの山なので、常設のページと分けて出す。
 */
export const ADSENSE_LINKED_ON = '2026-11-23';
const DAY = 86_400_000;
/** 解答速報（試験日の前後だけの山） */
export const isFlash = (page) => /\/guide\/r\d+-(?:\w+-)?answers$/.test(page);

/** 収益と訪問のレポート 2 つから、比べられない理由を並べる（空なら比べてよい） */
export function revenueWindowIssues(revenue, visits) {
  const issues = [];
  if (!revenue) return ['28日分のページ別収益が無い'];
  const { startDate, endDate, truncated } = revenue.meta;
  const days = Math.round((Date.parse(endDate) - Date.parse(startDate)) / DAY) + 1;
  if (days !== 28) issues.push(`収益の窓が${days}日（28日ではない）`);
  if (startDate < ADSENSE_LINKED_ON) issues.push(`収益の窓が計測の開始日 ${ADSENSE_LINKED_ON} より前にかかる`);
  if (truncated) issues.push('収益が件数で打ち切られている');
  if (!visits) issues.push('ページ別の訪問が無い');
  else if (visits.meta.startDate !== startDate || visits.meta.endDate !== endDate) issues.push(`訪問の窓 ${visits.meta.startDate}〜${visits.meta.endDate} が収益の窓 ${startDate}〜${endDate} と違う`);
  return issues;
}

/** @returns {{ total: object, flash: object[], evergreen: object[] }} 収益の多い順。訪問が取れないページは null（0 にしない） */
export function rankRevenuePages(revenue, visits, { minPageviews = 50 } = {}) {
  const visit = new Map(visits.rows.map((r) => [r.page, r]));
  const rows = revenue.rows.map((r) => {
    const v = visit.get(r.page);
    return {
      page: r.page,
      revenueYen: r.totalAdRevenue,
      pageviews: r.screenPageViews,
      revenuePer1000Views: r.screenPageViews >= minPageviews ? (r.totalAdRevenue / r.screenPageViews) * 1000 : null,
      sessions: v?.sessions ?? null,
      engagementRate: v?.engagementRate ?? null,
      averageSessionDuration: v?.averageSessionDuration ?? null,
    };
  }).sort((a, b) => b.revenueYen - a.revenueYen);
  const sum = (list) => list.reduce((a, r) => ({ pages: a.pages + 1, revenueYen: a.revenueYen + r.revenueYen, pageviews: a.pageviews + r.pageviews }), { pages: 0, revenueYen: 0, pageviews: 0 });
  const flash = rows.filter((r) => isFlash(r.page));
  const evergreen = rows.filter((r) => !isFlash(r.page));
  return { total: { flash: sum(flash), evergreen: sum(evergreen) }, flash, evergreen };
}
