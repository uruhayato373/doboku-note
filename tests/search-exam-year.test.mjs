import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './lib/load-ts.mjs';

const { rankedResults } = await loadTsModule('src/lib/search/search-client.ts');

test('2ページ目以降の指定年度を先頭へ移し、同順位内の順序と全件を保つ', async () => {
  const results = Array.from({ length: 15 }, (_, id) => ({ id: String(id) }));
  const q = '行政書士 過去問 令和6年度';
  const engine = { async search(query, options) {
    assert.equal(query, q);
    if (!options) return { results };
    assert.deepEqual(options.filters, { examYear: '令和6年度' });
    return { results: [results[14], results[12]] };
  } };
  const ordered = await rankedResults(engine, q);
  assert.deepEqual(ordered, [results[12], results[14], ...results.slice(0, 12), results[13]]);
  assert.equal(results[0].id, '0');
});

test('通常検索と複数年度の比較では絞り込み用の索引を読まない', async () => {
  const results = [{ id: 'one' }];
  const engine = { async search(_, options) {
    assert.equal(options, undefined);
    return { results };
  } };
  for (const q of ['行政書士 過去問', '令和6年度 合格率', '過去問 平成30年度 令和元年度']) {
    assert.equal(await rankedResults(engine, q), results);
  }
});
