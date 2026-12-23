import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { loadTsModule } from './lib/load-ts.mjs';

const { handbookPosition, handbookOfDoc, publishedHandbooks, practiceShelves } = await loadTsModule('src/lib/practice-handbook.ts');
const json = (path) => JSON.parse(readFileSync(join(REPO_ROOT, path), 'utf8'));
const config = json('config/practice-handbooks.json');
const doc = (slug, props = {}) => ({ slug, title: slug, published: true, ...props });
const practice = (s) => `civil-practice-${s}`;

test('手引きの順で前後がつながり、未公開の記事と空の章は飛ばす', () => {
  const book = {
    id: 'x', slug: 'x-handbook', published: true, title: 'X', chapters: [
      { id: 'a', title: 'A', summary: '', slugs: ['one', 'draft'], laws: ['river-act'] },
      { id: 'b', title: 'B', summary: '', slugs: ['draft'] },
      { id: 'c', title: 'C', summary: '', slugs: ['two'], drills: ['drill'] },
    ],
  };
  const docs = [doc(practice('two')), doc(practice('one')), doc(practice('draft'), { published: false }), doc(practice('drill')), doc('laws-river-act')];
  const first = handbookPosition('civil-practice', practice('one'), docs, [book]);
  assert.deepEqual(first.book.chapters.map((c) => c.id), ['a', 'c']);
  assert.deepEqual(first.chapter.laws.map((d) => d.slug), ['laws-river-act']);
  assert.equal(first.nav.prev, null);
  assert.equal(first.nav.next.slug, practice('two'));
  const last = handbookPosition('civil-practice', practice('two'), docs, [book]);
  assert.equal(last.chapterIndex, 1);
  assert.deepEqual(last.chapter.drills.map((d) => d.slug), [practice('drill')]);
  assert.equal(handbookPosition('civil-practice', practice('draft'), docs, [book]), null);
  assert.equal(handbookPosition('laws', practice('one'), docs, [book]), null);
});

test('公開前の手引きと棚は、どの記事にもつながらない', () => {
  const ids = config.handbooks.filter((h) => h.published).map((h) => h.id);
  assert.deepEqual(publishedHandbooks().map((h) => h.id), ids);
  assert.equal(practiceShelves() !== null, config.shelves.published);
  for (const h of config.handbooks.filter((b) => !b.published)) {
    for (const s of h.chapters.flatMap((c) => c.slugs)) assert.equal(handbookOfDoc(practice(s)), null, s);
  }
});

test('手引きの記事・法令・演習は実在するか企画に載っていて、記事は 1 つの手引きにだけ入る', () => {
  const planned = new Set(json('config/content-series.json').series.flatMap((s) => s.sections.flatMap((x) => x.items.flatMap((i) => i.paths ?? []))));
  const known = (path) => existsSync(join(REPO_ROOT, path)) || planned.has(path);
  const slugs = [];
  for (const h of config.handbooks) {
    assert.ok(!known(`content/site/civil-practice/${h.slug}/article.mdx`), `${h.slug} は記事の URL と重なる`);
    assert.equal(new Set(h.chapters.map((c) => c.id)).size, h.chapters.length);
    for (const c of h.chapters) {
      slugs.push(...c.slugs);
      for (const s of [...c.slugs, ...(c.drills ?? [])]) assert.ok(known(`content/site/civil-practice/${s}/article.mdx`), `${h.id}/${c.id}: ${s}`);
      for (const s of c.laws ?? []) assert.ok(known(`content/site/laws/${s}/article.mdx`), `${h.id}/${c.id}: 法令 ${s}`);
    }
  }
  assert.ok(slugs.length > 20, `${slugs.length} 本`);
  assert.equal(new Set(slugs).size, slugs.length);
});

test('実務の区分は、どれも 1 つの棚に入る', () => {
  const blocks = json('src/config/category-curriculum.json')['civil-practice'].fields.blocks.map((b) => b.id).sort();
  assert.deepEqual(config.shelves.items.flatMap((s) => s.blocks).sort(), blocks);
  const handbooks = new Set(config.handbooks.map((h) => h.id));
  for (const id of config.shelves.items.flatMap((s) => s.handbooks ?? [])) assert.ok(handbooks.has(id), id);
});
