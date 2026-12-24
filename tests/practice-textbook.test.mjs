import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import matter from 'gray-matter';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { loadTsModule } from './lib/load-ts.mjs';

const { municipalTextbook, practicePosition } = await loadTsModule('src/lib/practice-textbook.ts');
const { resolveArticleSeriesNav } = await loadTsModule('src/lib/next-in-series.ts');
const { handbookOfDoc } = await loadTsModule('src/lib/practice-handbook.ts');
const doc = (suffix, props = {}) => ({ slug: 'civil-practice-' + suffix, title: suffix, published: true, ...props });
const article = (suffix) => 'content/site/civil-practice/' + suffix + '/article.mdx';

test('既登録の企画に記事を追加すると、公開時だけ目次が延びる。重複・別カテゴリ・空章は除く', () => {
  const series = {
    entry: { hubItem: 'A-00' },
    sections: [
      { title: '入口', items: [{ id: 'A-00', paths: [article('hub')] }] },
      { title: '管理', items: [{ id: 'A-01', paths: [article('one'), article('two'), article('one')] }] },
      { title: '準備中', items: [{ id: 'A-02', paths: ['content/site/other/two/article.mdx', article('draft'), article('hidden')] }] },
    ],
  };
  const docs = [doc('one'), doc('hub'), doc('draft', { published: false }), doc('hidden', { hideFromCategory: true })];
  const before = municipalTextbook(docs, series);
  assert.deepEqual(before.chapters.map(c => c.title), ['入口', '管理']);
  assert.deepEqual(before.lessons.map(d => d.title), ['hub', 'one']);
  const after = municipalTextbook([...docs, doc('two', { shortTitle: '追加' })], series);
  assert.deepEqual(after.lessons.map(d => d.title), ['hub', 'one', '追加']);
  assert.equal(municipalTextbook([doc('one')], series), null);
});

test('公開済みの自治体記事がすべて目次順に前後でつながり、別シリーズに出ない', () => {
  const catalog = JSON.parse(readFileSync(join(REPO_ROOT, 'config/content-series.json'), 'utf8'));
  const series = catalog.series.find(s => s.id === 'municipal-civil-engineer');
  const docs = series.sections.flatMap(s => s.items.flatMap(item => item.paths ?? []))
    .filter(path => path.startsWith('content/site/civil-practice/') && existsSync(join(REPO_ROOT, path)))
    .map(path => doc(path.split('/')[3], matter(readFileSync(join(REPO_ROOT, path), 'utf8')).data))
    .filter(d => d.published && !d.hideFromCategory);
  const slugs = [...new Set(docs.map(d => d.slug))];
  assert.ok(slugs.length > 1, "前後を確認できるだけの公開記事が必要");
  const available = [doc('elsewhere'), ...docs.reverse()];
  const position = practicePosition('civil-practice', slugs[0], available);
  assert.equal(position.book.hub.slug, slugs[0]);
  assert.deepEqual(position.book.lessons.map(d => d.slug), slugs);
  assert.equal(new Set(position.book.chapters.map(c => c.anchor)).size, position.book.chapters.length);
  for (const [i, slug] of slugs.entries()) {
    if (handbookOfDoc(slug)) continue; // 公開中の手引きの記事は手引きの順でつながる（practice-handbook.test.mjs）
    const nav = resolveArticleSeriesNav('civil-practice', slug, available);
    assert.equal(nav.prev?.slug, slugs[i - 1], slug);
    assert.equal(nav.next?.slug, slugs[i + 1], slug);
  }
  assert.equal(practicePosition('civil-practice', available[0].slug, available), null);
  assert.equal(practicePosition('other', slugs[0], available), null);
});

test('実務カテゴリは同じ章の前後と新章だけを補い、何度更新しても二重登録しない', async () => {
  const { addPracticeLessons } = await loadTsModule('scripts/lib/practice-curriculum.ts');
  const blocks = [{ id: 'municipal', slugs: ['two'] }, { id: 'other', slugs: ['outside'] }];
  const chapters = [
    { anchor: 'a', title: '既存', items: [doc('one'), doc('two'), doc('three')] },
    { anchor: 'b', title: '新章', items: [doc('four'), doc('five')] },
  ];
  assert.deepEqual(addPracticeLessons(blocks, chapters), ['one', 'three', 'four', 'five']);
  assert.deepEqual(addPracticeLessons(blocks, chapters), []);
  assert.deepEqual(blocks.map(b => b.slugs), [['one', 'two', 'three'], ['four', 'five'], ['outside']]);
});
