// 添付の判定（assetParts / assetVerdict）と同期計画の保留（DN-1479）。架空の記事・PDF・台帳だけを使う。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assetParts, assetVerdict } from '../scripts/lib/note-republish-hash.mjs';
import { classifySync, countPlan } from '../scripts/lib/note-sync-plan.mjs';

const sha = (d) => createHash('sha256').update(d).digest('hex');
const ART = 'content/note/架空/mag/2026/article.md';

/** 記事 1 本（pdf/教材.pdf を作ると定めた仕様つき）。台帳は root 直下の Map として渡す。 */
function fixture(t, { withPdf, ledgerPdf }) {
  const root = mkdtempSync(join(tmpdir(), 'asset-verdict-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'content/note/架空/mag/2026');
  mkdirSync(join(dir, 'pdf'), { recursive: true });
  writeFileSync(join(dir, 'article.md'), '---\ntitle: x\n---\n本文\n');
  writeFileSync(join(root, 'content/note/架空/mag/magazine-pdf.json'), JSON.stringify({ srcDir: 'content/note/架空/mag', articles: [{ src: '2026/article.md', out: '教材' }] }));
  if (withPdf !== undefined) writeFileSync(join(dir, 'pdf/教材.pdf'), withPdf);
  const offloaded = new Map();
  if (ledgerPdf !== undefined) offloaded.set('content/note/架空/mag/2026/pdf/教材.pdf', sha(ledgerPdf));
  return { root, offloaded };
}
const parts = (f) => assetParts(ART, { root: f.root, offloaded: f.offloaded });

test('同じ版なら PDF を取り寄せる前（台帳だけ）と後（手元）でハッシュも判定も一致する', (t) => {
  const placed = fixture(t, { withPdf: 'v1', ledgerPdf: 'v1' });
  const absent = fixture(t, { ledgerPdf: 'v1' });
  const before = parts(absent), after = parts(placed);
  assert.equal(before.hash, after.hash);
  assert.deepEqual(before.ledgerOnly, ['pdf/教材.pdf']);
  assert.equal(assetVerdict(after.hash, after.parts, before).state, 'same');
});

test('取り寄せ後に中身が変わっていれば改訂として検出する（部品を記録済み）', (t) => {
  const old = parts(fixture(t, { withPdf: 'v1', ledgerPdf: 'v1' }));
  const placed = parts(fixture(t, { withPdf: 'v2', ledgerPdf: 'v2' }));
  const v = assetVerdict(old.hash, old.parts, placed);
  assert.equal(v.state, 'drift');
  assert.deepEqual(v.labels, ['pdf/教材.pdf']);
});

test('台帳の値が記録と違うなら、手元に無くても改訂として検出する（部品を記録済み）', (t) => {
  const old = parts(fixture(t, { withPdf: 'v1', ledgerPdf: 'v1' }));
  const ledgerOnly = parts(fixture(t, { ledgerPdf: 'v2' }));
  assert.equal(assetVerdict(old.hash, old.parts, ledgerOnly).state, 'drift');
});

test('台帳にも手元にも無い配布 PDF は、反映済みにも改訂にもせず照合不能にする（部品を記録済み）', (t) => {
  const old = parts(fixture(t, { withPdf: 'v1', ledgerPdf: 'v1' }));
  const none = parts(fixture(t, {}));
  assert.deepEqual(none.unplaced, ['pdf/教材.pdf']);
  const v = assetVerdict(old.hash, old.parts, none);
  assert.equal(v.state, 'unverified');
  assert.deepEqual(v.labels, ['pdf/教材.pdf']);
});

test('部品を記録していない旧記録は、PDF が絡んでハッシュが違えば照合不能、絡まなければ改訂', (t) => {
  const old = parts(fixture(t, { withPdf: 'v1', ledgerPdf: 'v1' }));
  assert.equal(assetVerdict(old.hash, undefined, parts(fixture(t, {}))).state, 'unverified');
  assert.equal(assetVerdict(old.hash, undefined, parts(fixture(t, { ledgerPdf: 'v2' }))).state, 'unverified', '台帳だけで決めた値は公開版の証明にならない');
  const img = fixture(t, { withPdf: 'v1', ledgerPdf: 'v1' });
  assert.equal(assetVerdict('0000000000000000', undefined, parts(img)).state, 'drift', '手元で全部確認できて違うなら改訂');
});

test('照合不能は同期計画で保留（blocked）になり、反映待ちにも反映済みにも数えない', () => {
  const base = { bodyReason: null, assetDrift: false, tagDrift: false, metaDrift: false, coverReason: null, abort: null, imageMissing: [], pdfPending: false, pdfLocal: false };
  const hold = classifySync({ ...base, assetUnverified: true });
  assert.equal(hold.status, 'blocked');
  assert.equal(hold.blocker, 'asset-unverified');
  assert.equal(hold.needsPdfPull, false);
  const revised = classifySync({ ...base, assetDrift: true });
  assert.equal(revised.status, 'ready');
  assert.equal(classifySync(base).status, 'synced');
  const items = [
    { ...hold, assetState: 'unverified' }, { ...revised, assetState: 'revised' }, { ...classifySync(base), assetState: null },
  ];
  const c = countPlan(items);
  assert.deepEqual([c.synced, c.ready, c.blocked, c.assetRevised, c.assetUnverified], [1, 1, 1, 1, 1]);
});
