/**
 * 本文リンクのクリック（body_link_click）を 出発ページ × 行き先 × 置き場所 で取る（fetch-ga4-cta-clicks --body-links）要求と行の正規化。
 * event_label に行き先のパス、cta_placement に body-text / body-card が入る（送信側は src/lib/body-link.mjs）。
 * 送信は 2026-12-18 の本番反映から。それより前の 0 は「押されなかった」ではなく未計測。
 */
import { BODY_LINK_CLICK_EVENT } from '../../src/lib/body-link.mjs';
import { japanFilter, andFilter } from './ga4-client.mjs';

/** @param {{ propertyId: string, startDate: string, endDate: string, japanOnly: boolean }} p */
export function buildBodyLinksRequest({ propertyId, startDate, endDate, japanOnly }) {
  return {
    property: propertyId,
    dateRanges: [{ startDate, endDate }],
    dimensions: [{ name: 'pagePath' }, { name: 'customEvent:event_label' }, { name: 'customEvent:cta_placement' }],
    metrics: [{ name: 'eventCount' }],
    dimensionFilter: andFilter([{ filter: { fieldName: 'eventName', stringFilter: { value: BODY_LINK_CLICK_EVENT } } }, japanOnly ? japanFilter() : null]),
    orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
  };
}

/** @returns {{ page: string, target: string, placement: string, eventCount: number }[]} */
export function parseBodyLinkRows(rows) {
  return rows.map((row) => ({
    page: row.dimensionValues?.[0]?.value ?? '',
    target: row.dimensionValues?.[1]?.value ?? '',
    placement: row.dimensionValues?.[2]?.value ?? '',
    eventCount: Number.parseInt(row.metricValues?.[0]?.value ?? '0', 10) || 0,
  }));
}
