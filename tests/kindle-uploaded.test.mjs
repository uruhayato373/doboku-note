import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { epubTitle, epubTitleIssue, kindleDrift, recordUploaded } from '../scripts/lib/kindle-uploaded.mjs'

test('recordUploaded: 上げた版を部品ごとに記録する（sha が無ければ何もしない）', () => {
  const b = {}
  recordUploaded(b, 'epub', 'aaa', { at: '2026-09-29', via: 'update-manuscript' })
  recordUploaded(b, 'cover', null, { at: '2026-09-29', via: 'update-cover' })
  assert.deepEqual(b, { uploaded: { epub: { sha256: 'aaa', at: '2026-09-29', via: 'update-manuscript' } } })
})

test('kindleDrift: 一致・ずれ・記録なし・手元なしを区別する', () => {
  const b = { uploaded: { epub: { sha256: 'aaa' }, cover: { sha256: 'ccc' } } }
  assert.deepEqual(kindleDrift(b, { epub: 'aaa', cover: 'ddd' }), { epub: 'ok', cover: 'drift' })
  assert.deepEqual(kindleDrift({}, { epub: 'aaa', cover: 'ccc' }), { epub: 'unknown', cover: 'unknown' })
  assert.deepEqual(kindleDrift(b, { epub: null, cover: 'ccc' }), { epub: 'missing', cover: 'ok' })
})

test('epubTitleIssue: 同じ id で作った別の本の EPUB を止める', () => {
  const book = { title: '技術士 建設部門 道路 二次 模範解答集' };
  assert.equal(epubTitleIssue('技術士　建設部門 道路 二次 模範解答集 ― 過去問 R03-R08 全18記事', book), null);
  assert.match(epubTitleIssue('技術士 建設部門 道路 二次 模範解答【令和8年度】 ― 令和8年度', book), /台帳と違う/);
  assert.match(epubTitleIssue(null, book), /読めない/);
});

test('epubTitle: OPF の書名を読む。壊れたファイルと無いファイルは null', () => {
  const dir = mkdtempSync(join(tmpdir(), 'epub-title-'));
  const ok = join(dir, 'ok.epub');
  writeFileSync(ok, zipSync({ 'EPUB/content.opf': strToU8('<package><dc:title id="t">本の題 ― 副題</dc:title></package>') }));
  const broken = join(dir, 'broken.epub');
  writeFileSync(broken, 'not a zip');
  assert.equal(epubTitle(ok), '本の題 ― 副題');
  assert.equal(epubTitle(broken), null);
  assert.equal(epubTitle(join(dir, 'none.epub')), null);
});
