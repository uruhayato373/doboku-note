// 写真の無いページに敷く共通写真と、入口ページの OGP の設定（config/ogp/settings.json・DN-1576）。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { ogpPhotoFor, pagePhotoVersion, photoOfPage, sharedPhotoFor, sharedPhotoPool } from '../scripts/lib/site-photo.mjs';
import { chapterSrcHash, collectChapters, collectHubs } from '../scripts/build/build-standards-ogp.mjs';

const read = (p) => JSON.parse(readFileSync(join(REPO_ROOT, p), 'utf8'));
const { sharedPhotos, hubs } = read('config/ogp/settings.json');
const categories = read('src/config/categories.json');

test('共通写真と入口の写真は、どれも版と実体のある記事の写真を指す', () => {
  const refs = [
    ...sharedPhotos.default,
    ...Object.values(sharedPhotos.categories).flatMap((c) => [...c.photos, ...(c.byTag ?? []).flatMap((t) => t.photos)]),
    ...hubs.pages.map((h) => h.photo),
  ];
  assert.ok(refs.length > 50);
  for (const ref of refs) assert.match(photoOfPage(ref).version, new RegExp(`^${ref}@.+`));
});

test('公開中の試験の資格は、すべて専用の入口画像を持つ', () => {
  const ids = new Set(hubs.pages.map((h) => h.path));
  const exams = categories.filter((c) => c.area === 'exam');
  assert.ok(exams.length > 10);
  assert.deepEqual(exams.filter((c) => !ids.has(`/exam/${c.slug}`)).map((c) => c.slug), []);
});

test('自分の写真がある記事はその版のまま（作り直しにならない）、無い記事は共通写真', () => {
  const own = ogpPhotoFor('civil-construction-1', 'guide-vs-pe', []);
  assert.equal(own.version, pagePhotoVersion('civil-construction-1', 'guide-vs-pe'));
  const shared = ogpPhotoFor('pe-comprehensive-management', 'depreciation', ['総合技術監理', '経済性管理']);
  assert.match(shared.version, /^[a-z0-9-]+\/[a-z0-9-]+@/);
  assert.deepEqual(ogpPhotoFor('pe-comprehensive-management', 'depreciation', ['経済性管理']), shared);
});

test('組はタグの完全一致（章は編名の部分一致）で上から選び、当たらなければ資格の候補、資格が無ければ既定', () => {
  const config = { default: ['d/d'], categories: { a: { photos: ['a/p'], byTag: [{ match: ['道路'], photos: ['a/road'] }, { match: ['河川'], photos: ['a/river'] }] } } };
  assert.deepEqual(sharedPhotoPool('a', ['河川', '道路'], { config }), ['a/road']);
  assert.deepEqual(sharedPhotoPool('a', ['道路編'], { config }), ['a/p']);
  assert.deepEqual(sharedPhotoPool('a', ['道路編'], { config, partial: true }), ['a/road']);
  assert.deepEqual(sharedPhotoPool('x', [], { config }), ['d/d']);
  assert.throws(() => sharedPhotoFor('x', 'k', [], { config }), /共通写真に使えない/);
});

test('章と入口はすべて srcHash を作れる（写真の指定が解決できる）', () => {
  const entries = [...collectHubs(), ...collectChapters()];
  assert.ok(entries.length > 500);
  for (const e of entries) assert.match(chapterSrcHash(e), /^[0-9a-f]{16}$/);
});
