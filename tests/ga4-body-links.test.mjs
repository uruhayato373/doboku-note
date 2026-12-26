/**
 * 本文リンク（fetch-ga4-cta-clicks --body-links）の要求・行・型を固定する。出発ページと行き先を取り違えると、
 * どの案内が効いたかを逆に読む。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBodyLinksRequest, parseBodyLinkRows } from '../scripts/lib/ga4-body-links.mjs';
import { Ga4Reports } from '../scripts/lib/dataset-schemas-search.mjs';

test('出発ページ・行き先・置き場所の順に取り、本文リンクのイベントだけに絞る', () => {
  const req = buildBodyLinksRequest({ propertyId: 'properties/1', startDate: '2026-12-19', endDate: '2026-12-25', japanOnly: true });
  assert.deepEqual(req.dimensions.map((d) => d.name), ['pagePath', 'customEvent:event_label', 'customEvent:cta_placement']);
  assert.equal(req.dimensionFilter.andGroup.expressions[0].filter.stringFilter.value, 'body_link_click');
  assert.deepEqual(parseBodyLinkRows([{ dimensionValues: [{ value: '/a' }, { value: '/b' }, { value: 'body-text' }], metricValues: [{ value: '3' }] }]), [
    { page: '/a', target: '/b', placement: 'body-text', eventCount: 3 },
  ]);
});

test('同じ組の重複は型で落ちる', () => {
  const schema = Ga4Reports.shape.reports.unwrap?.()?.shape?.['body-links'] ?? Ga4Reports.shape.reports.shape['body-links'];
  const row = { page: '/a', target: '/b', placement: 'body-text', eventCount: 1 };
  const report = (rows) => ({ stamp: '2026-12-26T00-00-00', meta: { startDate: '2026-12-19', endDate: '2026-12-25', windowKind: 'days', mode: 'body-links', japanOnly: true, propertyId: 'properties/520982192', rowCount: rows.length, truncated: false }, rows });
  const issues = (r) => schema.safeParse(r).error?.issues.map((i) => i.message).join() ?? '';
  assert.doesNotMatch(issues(report([row])), /重複/);
  assert.notEqual(issues(report([row, row])), issues(report([row])));
});
