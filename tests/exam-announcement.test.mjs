// 合格発表・申込締切の案内の 4 状態（直前・当日・後・延期/未確認）を、日本時間の固定時刻で固定する。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { loadTsModule } from './lib/load-ts.mjs';

const { fiscalYearOf, announcementPhase, announcementMessage, nextPhaseChangeMs } = await loadTsModule('src/lib/exam-announcement.ts');
const calendar = JSON.parse(readFileSync('config/exam-calendar.json', 'utf8'));
const jst = (value) => Date.parse(`${value}+09:00`);
const result = { kind: 'result', label: '合格発表', date: '2027-01-08' };

test('発表の前日23:59は直前、当日0:00から当日、翌日0:00から後', () => {
  const cases = [
    ['2027-01-07T23:59:00', 'before'], ['2027-01-07T23:59:59', 'before'],
    ['2027-01-08T00:00:00', 'day'], ['2027-01-08T12:00:00', 'day'], ['2027-01-08T23:59:59', 'day'],
    ['2027-01-09T00:00:00', 'after'],
  ];
  for (const [at, phase] of cases) assert.equal(announcementPhase(result, jst(at)), phase, at);
  assert.equal(nextPhaseChangeMs(result, jst('2027-01-07T23:59:00')), jst('2027-01-08T00:00:00'));
  assert.equal(nextPhaseChangeMs(result, jst('2027-01-08T00:00:00')), jst('2027-01-09T00:00:00'));
  assert.equal(nextPhaseChangeMs(result, jst('2027-01-09T00:00:00')), null);
});

test('講習締切は 2/1 の 23:59 まで当日、2/2 の 0:00 から締切後', () => {
  const event = calendar.exams['concrete-diagnostician'].events.applicationDeadline;
  const input = { kind: 'deadline', label: event.label, date: event.date };
  assert.equal(announcementPhase(input, jst('2027-02-01T23:59:00')), 'day');
  assert.equal(announcementPhase(input, jst('2027-02-02T00:00:00')), 'after');
  assert.match(announcementMessage(input, 'day').text, /^今日（2027年2月1日（月））が/);
  assert.match(announcementMessage(input, 'after').text, /を過ぎています/);
});

test('延期・未確認・日付未登録は、日付が過ぎていても未確認で、公式確認が先頭', () => {
  for (const input of [
    { ...result, status: 'postponed' },
    { ...result, status: 'unconfirmed' },
    { kind: 'result', label: '合格者 官報公告', window: '2027年2月（日付未発表）' },
    { ...result, date: undefined },
  ]) {
    const phase = announcementPhase(input, jst('2027-03-01T00:00:00'));
    assert.equal(phase, 'unconfirmed');
    assert.equal(announcementMessage(input, phase).officialFirst, true);
    assert.equal(nextPhaseChangeMs(input, 0), null);
  }
  assert.doesNotMatch(announcementMessage({ ...result, status: 'postponed' }, 'unconfirmed').text, /1月8日/);
});

test('台帳が翌年度の日付に替わったら、前の年度の記事は日付を出さず「過ぎています」と言う', () => {
  assert.equal(fiscalYearOf('2027-01-08'), 2026);
  assert.equal(fiscalYearOf('2027-04-01'), 2027);
  assert.equal(fiscalYearOf('2028-01-07'), 2027);
  const input = { kind: 'result', label: '第二次検定 合格発表', replacedYearLabel: '令和8年度' };
  const { text, officialFirst } = announcementMessage(input, announcementPhase(input, jst('2027-01-20T00:00:00')));
  assert.equal(text, '令和8年度の第二次検定 合格発表は過ぎています。');
  assert.equal(officialFirst, true);
});

test('どの状態も「発表された」と言わず、当日以降は公式確認が先頭', () => {
  for (const kind of ['result', 'deadline']) {
    for (const phase of [null, 'before', 'day', 'after']) {
      const { text, officialFirst } = announcementMessage({ ...result, kind }, phase);
      assert.doesNotMatch(text, /発表され|公表され|掲載され/);
      assert.equal(officialFirst, phase === 'day' || phase === 'after', `${kind} ${phase}`);
    }
  }
});

test('記事の ExamDateStatus が指す資格と行事は台帳にある', () => {
  let count = 0;
  for (const exam of readdirSync('content/site', { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const slug of readdirSync(`content/site/${exam.name}`)) {
      const path = `content/site/${exam.name}/${slug}/article.mdx`;
      if (!existsSync(path)) continue;
      for (const [, id, event] of readFileSync(path, 'utf8').matchAll(/<ExamDateStatus exam="([^"]+)" event="([^"]+)"/g)) {
        const entry = calendar.exams[id];
        assert.ok(entry?.events[event] || entry?.periods?.[event], `${path}: ${id}.${event}`);
        count++;
      }
    }
  }
  assert.ok(count > 0, 'ExamDateStatus が 1 件も検査されていない');
});
