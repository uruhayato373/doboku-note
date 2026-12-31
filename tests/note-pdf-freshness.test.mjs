import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { resolveLocalFiles } from '../scripts/lib/note-attach.mjs';
import { pickRegisteredCopy, setAsideStalePdfs, staleProblem, vaultPdfs } from '../scripts/lib/note-pdf-freshness.mjs';
import { vaultPdfMissing } from '../scripts/lib/note-sync-plan.mjs';

const hash = (s) => createHash('sha256').update(s).digest('hex');
const A = 'content/note/試験/R08/pdf/答案II1.pdf', B = 'content/note/試験/R08/pdf/答案II2.pdf', C = 'content/note/試験/R07/教材.pdf';
function fixture(t, entries) {
  const root = mkdtempSync(join(tmpdir(), 'note-fresh-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (rel, body) => { mkdirSync(dirname(join(root, rel)), { recursive: true }); writeFileSync(join(root, rel), body); };
  put('.claude/state/assets/drive-manifest.json', JSON.stringify({ entries }));
  return { root, put, dest: join(root, '.tmp/aside') };
}
const ALL = { [A]: { sha256: hash('A新') }, [B]: { sha256: hash('B新') }, [C]: { sha256: hash('C新') }, 'content/note/x/cover.png': { sha256: hash('png') } };

test('控えと違う版だけをよけ、同じ版と台帳に無い PDF は残す（消さない）', (t) => {
  const { root, put, dest } = fixture(t, ALL);
  const extra = 'content/note/試験/R08/pdf/未登録.pdf';
  put(A, 'A旧'); put(B, 'B新'); put(extra, 'x');
  assert.deepEqual(setAsideStalePdfs(root, dest, { dryRun: true }), { checked: 2, stale: [A] });
  assert.ok(existsSync(join(root, A)), 'dry-run は動かさない');
  assert.deepEqual(setAsideStalePdfs(root, dest), { checked: 2, stale: [A] });
  assert.equal(existsSync(join(root, A)), false);
  assert.equal(readFileSync(join(dest, A), 'utf8'), 'A旧');
  assert.ok(existsSync(join(root, B)) && existsSync(join(root, extra)));
  assert.deepEqual(setAsideStalePdfs(root, dest), { checked: 1, stale: [] });
});

test('貼る直前の関所は、控えと違う版を止める。濁点の表し方が違うパスでも照合する', (t) => {
  const { root, put } = fixture(t, { ...ALL, ['content/note/ガイド.pdf'.normalize('NFD')]: { sha256: hash('新') } });
  put(A, 'A旧'); put(B, 'B新'); put('content/note/ガイド.pdf'.normalize('NFC'), '旧'); put('content/note/新規.pdf', 'x');
  assert.match(staleProblem(join(root, A), root), /控えと違う版/);
  assert.match(staleProblem(A, root), /--pull --path/);
  assert.equal(staleProblem(join(root, B), root), null);
  assert.match(staleProblem(join(root, 'content/note/ガイド.pdf'.normalize('NFC')), root), /控えと違う版/);
  assert.equal(staleProblem(join(root, 'content/note/新規.pdf'), root), null);
});

test('台帳が読めない・PDF が 0 件なら、照合した扱いにせず投げる', (t) => {
  const { root } = fixture(t, { 'content/note/x/cover.png': { sha256: hash('png') } });
  assert.throws(() => vaultPdfs(root), /0 件/);
  assert.throws(() => vaultPdfs(join(root, '無い')));
});

test('同じ dir に別の記事の PDF が残っていても、よけた PDF は取り寄せの対象になる', (t) => {
  const { root, put } = fixture(t, ALL);
  put(B, 'B新');
  assert.equal(vaultPdfMissing(root, 'content/note/試験/R08', ALL), true);
  put(A, 'A新');
  assert.equal(vaultPdfMissing(root, 'content/note/試験/R08', ALL), false);
});

test('直下の旧版と pdf/ の新版が両方そろっても、控えで確かめた新版だけを貼る。確かめられなければ止める', (t) => {
  const old = 'content/note/試験/R06/答案II2.pdf', cur = 'content/note/試験/R06/pdf/答案II2.pdf';
  const at = (o, c) => ({ [old]: { sha256: hash('旧'), syncedAt: o }, [cur]: { sha256: hash('新'), syncedAt: c } });
  const { root, put } = fixture(t, at('2026-09-05T00:00:00Z', '2026-12-26T00:00:00Z'));
  const dir = join(root, 'content/note/試験/R06');
  const resolve = (pickDuplicate) => resolveLocalFiles(['答案II2.pdf'], dir, { existsSync, readdirSync, join, pickDuplicate });
  const pick = (files) => pickRegisteredCopy(files, dir, root);
  put(old, '旧'); put(cur, '新');
  assert.deepEqual(resolve(pick).resolved.map((r) => r.abs), [join(root, cur)]);
  assert.deepEqual(resolve().missing, ['答案II2.pdf'], '照合の手段を渡さなければ今までどおり止まる');
  put(cur, '書きかけ');
  assert.deepEqual(resolve(pick).missing, ['答案II2.pdf'], 'pdf/ の中身が控えと違う');
  put(cur, '新'); put(old, '別物');
  assert.deepEqual(resolve(pick).missing, ['答案II2.pdf'], '直下の中身が控えと違う');
  put(old, '旧');
  put('.claude/state/assets/drive-manifest.json', JSON.stringify({ entries: at('2026-12-27T00:00:00Z', '2026-12-26T00:00:00Z') }));
  assert.deepEqual(resolve(pick).missing, ['答案II2.pdf'], '直下のほうが後に登録されている');
});
