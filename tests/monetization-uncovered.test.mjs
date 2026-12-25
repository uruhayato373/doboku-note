// tests/monetization-uncovered.test.mjs — 収益集計の対象外 URL を理由で分ける（DN-1519）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyUncovered, summarizeUncovered } from '../scripts/lib/monetization-uncovered.mjs';

const context = { linkedChapters: new Set(['3-2']), unlistedCategories: new Set(['building-construction']) };
const kind = (page) => classifyUncovered(page, context).kind;

test('基準書は発行元・文書・章で分け、設問と照合していない章を「不要」と言い切らない', () => {
  assert.equal(kind('/standards/mlit/common/3-2/6'), 'standards-linked');
  assert.equal(kind('/standards/kinki/common/3-2'), 'standards-candidate');
  assert.equal(kind('/standards/mlit/common/8-1'), 'standards-unknown');
  assert.equal(kind('/standards/kinki/hikkei/3-2'), 'standards-lookup');
  assert.equal(kind('/standards/tohoku'), 'standards-entry');
  assert.equal(kind('/standards/tohoku/special'), 'standards-entry');
  assert.deepEqual(classifyUncovered('/standards/kinki/common/chapters/1-3', context), { page: '/standards/kinki/common/chapters/1-3', agency: 'kinki', document: 'common', chapter: '1-3', kind: 'standards-unknown' });
});

test('ツール・一覧・旧URL・壊れたURL・集計から外した資格を分け、照合できない記事は判定不能に残す', () => {
  assert.equal(kind('/tools/sling-tension'), 'tool');
  assert.equal(kind('/topics/roads'), 'listing');
  assert.equal(kind('/docs/road-management'), 'old-url');
  assert.equal(kind('/exam/civil-construction-'), 'broken-url');
  assert.equal(kind('/exam/pe-first-stage/primary/h29-basic%EF%BC%89'), 'broken-url');
  assert.equal(kind('/exam/building-construction/guide/niji-kotaekata'), 'unlisted-article');
  assert.equal(kind('/exam/civil-1st'), 'unknown');
});

test('内訳の和は入力の URL 数と同じ', () => {
  const pages = ['/standards/tohoku', '/tools/a', '/nowhere'];
  const s = summarizeUncovered(pages, new Map([['/tools/a', { users: 3 }]]), context);
  assert.equal(s.kinds.reduce((n, k) => n + k.urls, 0), 3);
  assert.equal(s.standards, 1);
});
