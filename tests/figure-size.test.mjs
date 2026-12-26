/** figure-size.test.mjs — 本文の図の寸法を実物から読めることを、公開している図の全数で確かめる（寸法が無いと読み込み時に本文と広告が動く） */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, relative } from 'node:path';
import sharp from 'sharp';
import { figureSize, svgSize } from '../src/lib/figure-size.mjs';
import { listFiles } from '../scripts/lib/fs-walk.mjs';
import { SITE_CONTENT_ROOT } from '../scripts/lib/repository-paths.mjs';

const srcOf = (file) => `/posts/${relative(SITE_CONTENT_ROOT, file).replaceAll('\\', '/')}`;

test('公開している SVG は全部、寸法を読める', () => {
  const files = listFiles(SITE_CONTENT_ROOT, { ext: '.svg' });
  assert.ok(files.length > 1000, `検査対象が少なすぎる: ${files.length}`);
  assert.deepEqual(files.map(srcOf).filter((src) => !(figureSize(src, SITE_CONTENT_ROOT)?.width > 0)), []);
});

test('WebP の寸法は画像ライブラリの読み取りと一致する', async () => {
  const files = listFiles(SITE_CONTENT_ROOT, { ext: '.webp' });
  assert.ok(files.length > 100, `検査対象が少なすぎる: ${files.length}`);
  const bad = [];
  for (const file of files.filter((_, i) => i % 10 === 0)) {
    const { width, height } = await sharp(file).metadata();
    const got = figureSize(srcOf(file), SITE_CONTENT_ROOT);
    if (got?.width !== width || got?.height !== height) bad.push(srcOf(file));
  }
  assert.deepEqual(bad, []);
});

test('手元に無い図・別の場所の画像・viewBox の無い SVG は null（呼び出し側の指定を使う）', () => {
  assert.equal(figureSize('/posts/none/none/img/none.svg', SITE_CONTENT_ROOT), null);
  assert.equal(figureSize('/images/logo.svg', SITE_CONTENT_ROOT), null);
  assert.equal(figureSize('/posts/../secret.svg', SITE_CONTENT_ROOT), null);
  assert.equal(svgSize('<svg width="10">'), null);
  assert.equal(svgSize('<svg viewBox="0 0 400 500" style="width:100%">').fluid, true);
  assert.equal(svgSize('<svg viewBox="0 0 400 500" width="400">').fluid, false);
});
