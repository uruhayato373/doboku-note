/**
 * 公開中の単品記事の題名 → productId の索引（scripts/lib/note-published-product-ids.mjs）を固定する。
 * 守ること:
 *   1. 公開中の有料の単品は 1 本残らず引ける（1 本でも引けないと、それが初めて売れた土曜に note-sales がその月を書けない）
 *   2. 既に売れた記事は台帳と同じ id になる（違う id だと商品別の集計が割れる）
 *   3. 引いた id は資格に分類でき、別の記事と重ならない
 *   4. 決められないものは推定しない（null ＝ 今までどおり書かずに止まる）
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';
import { datasetPath } from '../scripts/lib/datasets.mjs';
import { normalizeTitle } from '../scripts/lib/note-bank-articles.mjs';
import { publishedArticleIndex, publishedPaidArticles, publishedProductId } from '../scripts/lib/note-published-product-ids.mjs';
import { classifySale, loadLineupConfig } from '../scripts/lib/product-lineup.mjs';
import { canonicalizeProductId, publishedUnresolved, resolveSaleEntry } from '../scripts/lib/sales-normalize.mjs';

const readJson = (id) => JSON.parse(readFileSync(join(ROOT, datasetPath(id)), 'utf8'));
const catalogSource = readFileSync(join(ROOT, 'src/lib/note-magazines.ts'), 'utf8');
const { items } = readJson('state.note-published');
const { sales } = readJson('note.sales');
const index = publishedArticleIndex(items, catalogSource);

test('公開中の有料の単品はすべて productId が決まり、資格に分類できる', () => {
  const rows = publishedPaidArticles(items, catalogSource);
  assert.ok(rows.length > 0, '公開中の有料の単品が 0 件（検査不成立）');
  const missing = rows.filter((r) => index.get(normalizeTitle(r.item.title)) !== r.productId).map((r) => r.item.path);
  assert.deepEqual(missing, [], '引けない記事がある。note-published-product-ids.mjs の PATH_RULES に置き場の規則を足す（または記事の utmCampaign を記事ごとに分ける）');
  const config = loadLineupConfig();
  assert.deepEqual(rows.filter((r) => !classifySale(config, r.productId)).map((r) => r.productId), [], '資格に分類できない id がある');
});

test('既に売れた記事は、台帳に記録済みの id と同じになる', () => {
  const sold = sales.filter((s) => index.has(normalizeTitle(s.title)));
  assert.ok(sold.length > 0, '台帳と照合できる記事が 0 件（検査不成立）');
  assert.deepEqual(sold.filter((s) => index.get(normalizeTitle(s.title)) !== canonicalizeProductId(s.productId)).map((s) => `${s.productId} ≠ ${index.get(normalizeTitle(s.title))}`), []);
});

test('初めて売れた単品で note-sales を止めない（手当表・カタログに無い記事も公開の台帳から引く）', () => {
  const item = items.find((i) => i.path === 'content/note/技術士建設部門/magazines/BK-10_鉄道/R05/article-II2.md');
  const raw = { title: `記事購入・${item.title}`, date: '2027-01-02' };
  assert.equal(resolveSaleEntry(raw, [], 0).resolved, false);
  const hit = resolveSaleEntry(raw, [], 0, null, index);
  assert.deepEqual(hit, { type: 'article', productId: 'article:bk-railway-r05-ii2', resolved: true });
  assert.deepEqual(publishedUnresolved([{ ...raw, title: item.title, productId: hit.productId }], items), []);
});

test('決められない記事は推定しない', () => {
  const path = 'content/note/新しい資格/magazines/新しい置き場/article.md';
  assert.equal(publishedProductId({ path, utmCampaign: null }), null);
  assert.equal(publishedProductId({ path, utmCampaign: 'shared-campaign' }, { sharedCampaign: true }), null);
  assert.equal(publishedProductId({ path: 'content/note/技術士総監/magazines/総監記述式-設問3国家施策バンク/新テーマ/article.md', utmCampaign: 'x' }), null, '表に無い置き場は campaign へ落とさない');
  const twin = (noteId) => ({ path: `content/note/x/${noteId}/article.md`, noteId, utmCampaign: noteId, title: '同じ題名', status: 'published', pricing: 'paid' });
  assert.equal(publishedArticleIndex([twin('na1'), twin('na2')], '').size, 0, '題名が重なる記事は入れない');
});
