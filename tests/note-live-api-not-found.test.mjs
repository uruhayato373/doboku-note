// note の公開 API が 404（not_found）を返したとき、空の本文として「破損なし」にしないこと。
// 2026-12-03: 「投稿する」が効かず下書きのままの記事を、公開後の検査が OK と言った（ncb27fb31a190）。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseNoteApiResponse } from '../scripts/lib/note-live-check.mjs';

test('not_found の応答は data を返さず error にする', () => {
  const r = parseNoteApiResponse('{"error":{"message":"bad access","type":"not_found"}}');
  assert.equal(r.data, null);
  assert.match(r.error, /^not_found/);
});

test('data の無い応答も error にする', () => {
  assert.deepEqual(parseNoteApiResponse('{}'), { data: null, error: 'no data' });
});

test('公開済みの応答は data を返す', () => {
  const r = parseNoteApiResponse('{"data":{"status":"published","body":"<p>a</p>"}}');
  assert.equal(r.error, null);
  assert.equal(r.data.status, 'published');
});
