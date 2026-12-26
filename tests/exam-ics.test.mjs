import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIcs, foldLine, nextDay, upcomingEvents } from '../src/lib/exam-ics.mjs';

const calendar = JSON.parse(readFileSync(new URL('../config/exam-calendar.json', import.meta.url), 'utf8'));
const base = { examId: 'x', examLabel: '試験', source: 'https://example.com/', verifiedAt: '2026-12-22' };

test('終日の予定は翌日を終わりにする（年末・閏日）', () => {
  assert.equal(nextDay('2026-12-31'), '2027-01-01');
  assert.equal(nextDay('2028-02-28'), '2028-02-29');
  const ics = buildIcs({ ...base, events: [{ id: 'a', label: '検定', date: '2027-07-04' }] });
  assert.match(ics, /DTSTART;VALUE=DATE:20270704\r\nDTEND;VALUE=DATE:20270705\r\n/);
});

test('日程が変わっても UID は同じで、確認日が新しい版の番号が大きい', () => {
  const read = (verifiedAt, date) => buildIcs({ ...base, verifiedAt, events: [{ id: 'a', label: '検定', date }] });
  const pick = (ics, key) => ics.match(new RegExp(`${key}:(.*)\r\n`))[1];
  const before = read('2026-12-22', '2027-07-04');
  const after = read('2027-01-10', '2027-07-11');
  assert.equal(pick(before, 'UID'), pick(after, 'UID'));
  assert.ok(Number(pick(after, 'SEQUENCE')) > Number(pick(before, 'SEQUENCE')));
});

test('過ぎた日程と未発表の日程は出さず、当日は出す', () => {
  const exam = { events: { past: { label: 'p', date: '2026-10-04' }, today: { label: 't', date: '2026-12-26' }, later: { label: 'l', date: '2027-01-08' }, none: { label: 'n' } } };
  assert.deepEqual(upcomingEvents(exam, '2026-12-26').map((e) => e.id), ['today', 'later']);
});

test('長い行は 75 オクテット以内に折り、つなぐと元に戻る', () => {
  const line = `SUMMARY:${'技術士第二次試験、'.repeat(12)}`;
  const folded = foldLine(line).split('\r\n');
  assert.ok(folded.length > 1 && folded.every((l) => new TextEncoder().encode(l).length <= 75));
  assert.equal(folded.map((l, i) => (i ? l.slice(1) : l)).join(''), line);
});

test('正本の全試験で、UID が重複しない予定ファイルが作れる', () => {
  let count = 0;
  for (const [examId, exam] of Object.entries(calendar.exams)) {
    const events = upcomingEvents(exam, '2000-01-01');
    const ics = buildIcs({ examId, examLabel: exam.label, source: exam.source ?? '', verifiedAt: calendar.verifiedAt, events });
    const uids = [...ics.matchAll(/^UID:(.*)$/gm)].map((m) => m[1]);
    assert.equal(uids.length, events.length);
    assert.equal(new Set(uids).size, uids.length);
    count += uids.length;
  }
  assert.ok(count > 50, `検査した予定 ${count} 件`);
});
