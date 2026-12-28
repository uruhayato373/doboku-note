import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectScheduleEvents } from '../scripts/lib/schedule-events.mjs';
import { firstLine, loadExamNamer } from '../scripts/lib/schedule-labels.mjs';
import { REPO_ROOT as ROOT } from '../scripts/lib/repository-paths.mjs';

test('firstLine: URL・タグだけの行を飛ばし、長い行は文字単位で切る', () => {
  assert.equal(firstLine('\nhttps://example.com\n#土木\n 本文です \n次'), '本文です');
  assert.equal(firstLine('あ'.repeat(5), 3), 'あああ…');
  assert.equal(firstLine(null), null);
});

test('資格の短い id を名前にし、資格でないものは null', () => {
  const name = loadExamNamer(ROOT);
  assert.equal(name('civil-1+2'), '1級土木・2級土木');
  assert.equal(name('account'), null);
  assert.equal(name(undefined), null);
});

// 予定名にフォルダ名・台帳の id（entry-w01-meaning など）が出ると、人が見て中身が分からない
test('実データの予定名に、フォルダ名・台帳の id が残っていない', async () => {
  const { events } = await collectScheduleEvents(ROOT);
  const kinds = ['ig-status', 'x-status', 'x-campaign', 'video-status', 'note-articles'];
  const targets = events.filter((e) => kinds.includes(e.sourceId));
  for (const kind of kinds) assert.ok(targets.some((e) => e.sourceId === kind), `${kind} の予定が 0 件（検査していない）`);
  const raw = targets.filter((e) => /[a-z]+\d*-[a-z0-9]+-[a-z0-9]|(?:^|[\s:/])(?:civil|pe|concrete|pavement)-\w/.test(e.label) || !/[ぁ-んァ-ヶ一-龠]/.test(e.label));
  assert.deepEqual(raw.map((e) => `${e.sourceId}: ${e.label}`), []);
});
