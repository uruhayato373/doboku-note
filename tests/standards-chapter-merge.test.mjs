import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { isMergedChapterDocument, mergedChapterDocuments } from '../src/lib/standards-chapter-merge.mjs';

// 近畿版へまとめる文書の判定。本文が同じでも、地方の訂正・追加を差し込んだ文書（中国版）はまとめない。
// まとめると章ページが作られず、差し込みが画面に 1 つも出ない（2026-12-03 に発見）。

const comparison = JSON.parse(readFileSync(join(REPO_ROOT, 'content/site/standards-articles/comparison.json'), 'utf8'));

test('差し込みのある文書はまとめない', () => {
  const fake = { rows: [
    { agencyId: 'a', documentId: 'common', status: 'identical', amendedChapterIds: [] },
    { agencyId: 'b', documentId: 'common', status: 'identical', amendedChapterIds: ['1-1'] },
    { agencyId: 'c', documentId: 'common', status: 'different' },
  ] };
  assert.deepEqual(mergedChapterDocuments(fake).map((r) => r.agencyId), ['a']);
});

test('実データ: 中国版は差し込みがあるのでまとめず、差し込みの無い同じ本文の局はまとめる', () => {
  const chugoku = comparison.rows.find((r) => r.agencyId === 'chugoku' && r.documentId === 'common');
  assert.ok(chugoku.amendedChapterIds.length > 0, '中国版の差し込みの章が記録されていない');
  assert.equal(isMergedChapterDocument(comparison, 'chugoku', 'common'), false);
  const merged = mergedChapterDocuments(comparison).map((r) => r.agencyId).sort();
  assert.ok(merged.length > 0, 'まとめる文書が 0 件（検査が成立しない）');
  assert.ok(!merged.includes('chugoku'));
});
