import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import {
  checkConfirmationText, checkDateReadback, jstScheduleParts, monthSteps,
  normalizeDateField, scheduleDateLimit, scheduleRangeError,
} from '../scripts/lib/ig-schedule-date.mjs';
import { visibleMonthOf } from '../scripts/lib/instagram-planner-check.mjs';
import { REPO_ROOT } from '../scripts/lib/repository-paths.mjs';

const jst = (s) => new Date(`${s}+09:00`);

test('予約日時は JST の日付・時刻・日付欄の書式にする', () => {
  assert.deepEqual(jstScheduleParts(jst('2027-01-12T20:30')), { date: '2027-01-12', time: '20:30', field: '2027/01/12' });
  assert.deepEqual(jstScheduleParts(jst('2027-01-01T00:10')), { date: '2027-01-01', time: '00:10', field: '2027/01/01' });
});

test('日付欄の表示値は書式が違っても同じ日に読む', () => {
  assert.equal(normalizeDateField('2026年12月10日'), '2026-12-10');
  assert.equal(normalizeDateField('2027/01/08'), '2027-01-08');
  assert.equal(normalizeDateField('2027-1-8'), '2027-01-08');
  assert.equal(normalizeDateField(''), null);
});

test('DN-1422: 1/12 を入れても欄が既定日のままなら止める', () => {
  // 2026-12-10 の実測: 受け付けない日付を入れると欄は「2026年12月10日」のまま残った
  assert.equal(checkDateReadback('2027-01-12', ['2026年12月10日']).ok, false);
  assert.equal(checkDateReadback('2027-01-08', ['2027年1月8日']).ok, true);
  assert.equal(checkDateReadback('2027-01-08', ['2027年1月8日', '2026年12月10日']).ok, false, '欄が 2 つなら全部一致が要る');
  assert.equal(checkDateReadback('2027-01-08', []).ok, false, '1 つも読めなければ通さない');
});

test('DN-1422: 確定画面の日時が指定と違えば mismatch・出ていなければ unverified', () => {
  const when = jst('2027-01-12T20:30');
  assert.equal(checkConfirmationText('投稿の日時が指定されました 2026/12/10 20:30', when).status, 'mismatch');
  assert.equal(checkConfirmationText('投稿の日時が指定されました 2027/01/12 20:30', when).status, 'match');
  assert.equal(checkConfirmationText('2027年1月12日(火) 20:30 に公開', when).status, 'match');
  assert.equal(checkConfirmationText('投稿の日時が指定されました', when).status, 'unverified');
});

test('受付範囲は今日（JST）から 29 日後の日付まで', () => {
  const now = jst('2026-12-10T10:58').getTime();
  assert.equal(scheduleDateLimit(now), '2027-01-08');
  assert.equal(scheduleRangeError(jst('2027-01-08T20:30'), now), null, '29 日後の夜は時刻差で 29 日を超えても入る（実測）');
  assert.match(scheduleRangeError(jst('2027-01-09T20:30'), now), /受付範囲外/);
  assert.match(scheduleRangeError(jst('2026-12-10T11:00'), now), /20 分後/);
  // 2026-12-09 夜に 1/12 を指定した実例は範囲外
  assert.match(scheduleRangeError(jst('2027-01-12T20:30'), jst('2026-12-09T23:00').getTime()), /受付範囲外/);
});

test('プランナーの月送りの回数を表示中の月から決める', () => {
  assert.equal(visibleMonthOf('12月\n2026年\n今日'), '2026-12');
  assert.equal(visibleMonthOf('読み込み中'), null);
  assert.equal(monthSteps('2026-12', '2027-01'), 1);
  assert.equal(monthSteps('2027-01', '2026-11'), -2);
  assert.equal(monthSteps('2026-12', '2026-12'), 0);
  assert.equal(monthSteps(null, '2026-12'), null);
});

test('DN-1422: 範囲外の日付は --dry-run でもブラウザを開く前に exit 1', () => {
  const far = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000);
  const { date, time } = jstScheduleParts(far);
  const result = spawnSync(process.execPath, [
    join(REPO_ROOT, 'node_modules/tsx/dist/cli.mjs'),
    join(REPO_ROOT, 'scripts/publish-ig-bs/publish-ig-bs.ts'),
    'post', 'civil-1/keyword-packs/entry-w05-purpose-beyond-allowance', '--schedule', `${date}T${time}`, '--dry-run',
  ], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 60_000 });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /受付範囲外/);
});
