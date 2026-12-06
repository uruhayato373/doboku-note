import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBingDate, normalizeBing, redactKey } from '../scripts/lib/bing-webmaster.mjs';

test('parseBingDate applies the WCF offset to the local calendar day', () => {
  // 2026-09-14T00:00:00-07:00 = 2026-09-14T07:00:00Z
  assert.equal(parseBingDate('/Date(1789369200000-0700)/'), '2026-09-14');
  assert.equal(parseBingDate('/Date(1789369200000)/'), '2026-09-14');
  assert.equal(parseBingDate('garbage'), null);
});

test('normalizeBing keeps query/page rows since the cutoff and sorts by date', () => {
  const body = { d: [
    { Date: '/Date(1789369200000-0700)/', Query: '1級土木 過去問', Clicks: 3, Impressions: 40, AvgClickPosition: 4.2, AvgImpressionPosition: 6.1 },
    { Date: '/Date(1780000000000-0700)/', Query: 'old', Clicks: 1, Impressions: 2 },
  ] };
  const rows = normalizeBing('query', body, { since: '2026-08-01' });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { date: '2026-09-14', clicks: 3, impressions: 40, query: '1級土木 過去問', avgClickPosition: 4.2, avgImpressionPosition: 6.1 });
  assert.equal(normalizeBing('page', body)[1].page, '1級土木 過去問');
  assert.deepEqual(normalizeBing('traffic', { d: [{ Date: '/Date(1789369200000-0700)/', Clicks: 5, Impressions: 9 }] }), [{ date: '2026-09-14', clicks: 5, impressions: 9 }]);
  assert.deepEqual(normalizeBing('query', null), []);
});

test('redactKey hides the API key in URLs and errors', () => {
  assert.equal(redactKey('GET https://x/y?siteUrl=a&apikey=SECRET123 failed'), 'GET https://x/y?siteUrl=a&apikey=*** failed');
});

test('normalizeBingCrawl keeps crawl and index counts, and leaves fields missing from the response as null (not 0)', async () => {
  const { normalizeBingCrawl } = await import('../scripts/lib/bing-webmaster.mjs');
  const body = { d: [
    { Date: '/Date(1789369200000-0700)/', CrawledPages: 120, InIndex: 1500, InLinks: 40, Code2xx: 110, Code301: 6, Code302: 0, Code4xx: 3, Code5xx: 1, AllOtherCodes: 0, BlockedByRobotsTxt: 2, CrawlErrors: 4, ContainsMalware: 0 },
    { Date: '/Date(1780000000000-0700)/', CrawledPages: 1 },
  ] };
  const rows = normalizeBingCrawl(body, { since: '2026-08-01' });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { date: '2026-09-14', crawledPages: 120, inIndex: 1500, inLinks: 40, code2xx: 110, code301: 6, code302: 0, code4xx: 3, code5xx: 1, allOtherCodes: 0, blockedByRobotsTxt: 2, crawlErrors: 4, containsMalware: 0 });
  const sparse = normalizeBingCrawl({ d: [{ Date: '/Date(1789369200000-0700)/', CrawledPages: 5 }] })[0];
  assert.equal(sparse.crawledPages, 5);
  assert.equal(sparse.inIndex, null);
  assert.deepEqual(normalizeBingCrawl(null), []);
});

test('normalizeBingIssues / normalizeBingFeeds / hasFeed read crawl issues and registered sitemaps', async () => {
  const { normalizeBingIssues, normalizeBingFeeds, hasFeed } = await import('../scripts/lib/bing-webmaster.mjs');
  assert.deepEqual(normalizeBingIssues({ d: [{ Url: 'https://doboku-note.com/x', HttpCode: 404, Issues: 32, InLinks: 10 }] }), [{ url: 'https://doboku-note.com/x', httpCode: 404, issues: 32, inLinks: 10 }]);
  const feeds = normalizeBingFeeds({ d: [{ Url: 'https://doboku-note.com/sitemap.xml', Type: 'Sitemap', Status: 'Success', UrlCount: 2198, Submitted: '/Date(1789369200000-0700)/', LastCrawled: 'garbage' }] });
  assert.deepEqual(feeds, [{ url: 'https://doboku-note.com/sitemap.xml', type: 'Sitemap', status: 'Success', urlCount: 2198, submitted: '2026-09-14', lastCrawled: null }]);
  assert.equal(hasFeed(feeds, 'https://doboku-note.com/sitemap.xml'), true);
  assert.equal(hasFeed(feeds, 'https://DOBOKU-note.com/sitemap.xml/'), true);
  assert.equal(hasFeed(feeds, 'https://doboku-note.com/other.xml'), false);
  assert.equal(hasFeed([], 'https://doboku-note.com/sitemap.xml'), false);
});
