import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { buildIcs, foldLine, nextDay, upcomingEvents } from '../src/lib/exam-ics.mjs';
import { hubCategory, nextSteps } from '../src/lib/exam-next-steps.mjs';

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

test('中止・延期の日は同じ UID の取消になり、通常の日には取消が付かない', () => {
  const exam = (status) => ({ events: { a: { label: '検定', date: '2027-07-04', kind: 'exam', status } } });
  const ics = (status) => buildIcs({ ...base, events: upcomingEvents(exam(status), '2026-12-26') });
  for (const [status, label] of [['cancelled', '中止'], ['postponed', '延期']]) {
    assert.match(ics(status), /STATUS:CANCELLED\r\n/);
    assert.ok(ics(status).includes(`SUMMARY:【${label}】試験 検定`));
    assert.ok(ics(status).includes('UID:x-a@doboku-note.com'));
  }
  assert.doesNotMatch(ics(undefined), /STATUS:CANCELLED/);
});

test('予定には戻るページの URL が入り、行き先は実在する（全試験・申込／受験／発表）', () => {
  const page = 'https://doboku-note.com/tools/juken-shikaku?type=rccm';
  assert.ok(buildIcs({ ...base, events: [{ id: 'a', label: '締切', date: '2027-06-10', page }] }).includes(`URL:${page}\r\n`));
  let checked = 0;
  for (const examId of Object.keys(calendar.exams)) {
    const registry = JSON.parse(readFileSync(join(REPO_ROOT, 'config/qualification-registry.json'), 'utf8'));
    if (!registry.qualifications.some((q) => q.id === examId && q.portfolio === 'active')) continue;
    const steps = nextSteps(examId, `/exam/${hubCategory(examId)}`);
    assert.deepEqual(Object.keys(steps), Object.keys(calendar.eventKinds));
    for (const { href } of Object.values(steps)) {
      const [, area, category, group, slug] = href.split('?')[0].split('/');
      const file = area === 'tools' ? `src/app${href.split('?')[0]}/page.tsx` : group ? `content/site/${category}/${group}-${slug}/article.mdx` : `content/site/${category}`;
      assert.ok(existsSync(join(REPO_ROOT, file)), `${examId} ${href}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 60, `検査した行き先 ${checked} 件`);
});
