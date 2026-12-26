import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';
import { computeStudyPlan, defaultExamDate, parseDate, STUDY_ENTRIES } from '../src/lib/study-plan.mjs';

const base = { today: '2026-12-26', examDate: '2027-07-04', daysPerWeek: '5', hoursPerDay: '1.5', reviewPercent: '30' };

test('手計算と一致（190日×5/7=135.71日×1.5h=203.6h、復習30%=61.1h、今週7.5h）', () => {
  const r = computeStudyPlan(base);
  assert.equal(r.ok, true);
  assert.deepEqual([r.remainingDays, r.studyDays, r.totalHours, r.reviewHours, r.practiceHours], [190, 135.7, 203.6, 61.1, 142.5]);
  assert.deepEqual([r.weekSpan, r.weekHours, r.weekReviewHours, r.weekPracticeHours], [7, 7.5, 2.3, 5.2]);
  assert.equal(r.basis.length, 5);
});

test('残り0日・週0日・1週間未満', () => {
  assert.equal(computeStudyPlan({ ...base, examDate: '2026-12-26' }).totalHours, 0);
  assert.equal(computeStudyPlan({ ...base, daysPerWeek: '0' }).totalHours, 0);
  const short = computeStudyPlan({ ...base, examDate: '2026-12-29', daysPerWeek: '7', hoursPerDay: '２' });
  assert.deepEqual([short.remainingDays, short.weekSpan, short.weekHours], [3, 3, 6]);
});

test('過去の日付・実在しない日付・空欄・負値・過大値は計算しない', () => {
  for (const patch of [
    { examDate: '2026-12-25' }, { examDate: '2027-02-30' }, { examDate: '' }, { examDate: '2040-01-01' },
    { daysPerWeek: '8' }, { daysPerWeek: '2.5' }, { hoursPerDay: '25' }, { hoursPerDay: '-1' }, { hoursPerDay: '' }, { reviewPercent: '101' }, { reviewPercent: 'abc' },
  ]) {
    const r = computeStudyPlan({ ...base, ...patch });
    assert.equal(r.ok, false, JSON.stringify(patch));
    assert.ok(r.errors.length >= 1);
  }
});

test('既定の試験日は今日以降の確定日だけ', () => {
  assert.equal(defaultExamDate('2027-07-04', '2026-12-26'), '2027-07-04');
  assert.equal(defaultExamDate('2026-12-26', '2026-12-26'), '2026-12-26');
  assert.equal(defaultExamDate('2026-07-20', '2026-12-26'), '');
  assert.equal(defaultExamDate(undefined, '2026-12-26'), '');
  assert.equal(parseDate('2027-13-01'), null);
});

test('試験ごとの入口は公開中のページだけを指し、コンクリート技士がある', () => {
  assert.ok(STUDY_ENTRIES['concrete-engineer'].length >= 2);
  let checked = 0;
  for (const { href } of Object.values(STUDY_ENTRIES).flat()) {
    checked += 1;
    const [, area, category, group, rest] = href.split('/');
    if (area === 'tools') {
      assert.ok(existsSync(join(REPO_ROOT, `src/app${href}/page.tsx`)), href);
      continue;
    }
    const file = [rest, `${group}-${rest}`].map((dir) => join(REPO_ROOT, `content/site/${category}/${dir}/article.mdx`)).find((path) => existsSync(path));
    assert.ok(file, href);
    assert.match(readFileSync(file, 'utf8'), /^published: true$/m, href);
  }
  assert.ok(checked >= 12);
});
