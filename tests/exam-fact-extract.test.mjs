// tests/exam-fact-extract.test.mjs
//
// 記事本文の試験日・合格率を正本と照らす拾い方（scripts/lib/exam-fact-extract.mjs）の回帰テスト。
// 「正しい値は通す」「誤記は止める」「年度が違う・読めない値は照合しない（偽陽性を出さない）」を固定する。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkExamDates, checkPassRates } from '../scripts/lib/exam-fact-extract.mjs';
import { run } from '../scripts/checks/check-exam-facts-in-articles.mjs';

const ev = (date, kind) => ({ date, kind, label: '' });
const calendar = {
  exams: {
    'civil-construction-1': {
      year: 2026,
      events: {
        first: ev('2026-07-05', 'exam'),
        second: ev('2026-10-04', 'exam'),
        firstResult: ev('2026-08-13', 'result'),
        secondResult: ev('2027-01-08', 'result'),
        applicationOpen: ev('2026-03-23', 'application'),
        applicationDeadline: ev('2026-04-06', 'application'),
      },
    },
    rccm: { year: 2026, events: { applicationDeadline: ev('2026-06-10', 'application') } },
  },
};
const stats = {
  exams: {
    'civil-construction-1': {
      latest: { fiscalYear: 2025, stages: { first: { passRate: 43.1 }, second: { passRate: 38.9 } } },
      history: [{ fiscalYear: 2024, stages: { first: { passRate: 44.4 }, second: { passRate: 41.2 } } }],
    },
    'pe-construction': { latest: { fiscalYear: 2025, stage: 'final', passRate: 9.3 } },
    surveyor: { latest: { fiscalYear: 2026, passRate: 24.2 } },
    'assistant-surveyor': { latest: { fiscalYear: 2026, passRate: 44.4 } },
    rccm: { latest: { fiscalYear: 2025, passRate: 34.4 }, history: { 2023: { passRate: 40.9 } } },
  },
};
const examIds = new Set([...Object.keys(calendar.exams), ...Object.keys(stats.exams)]);
const dates = (text, dir = 'civil-construction-1') => checkExamDates({ text, dir, calendar });
const rates = (text, dir = 'civil-construction-1', title = '') => checkPassRates({ text, dir, stats, examIds, title });

test('試験日: 正しい日付は照合して通す', () => {
  const r = dates('令和8年度の第一次検定は2026年7月5日に行われ、合格発表は8月13日でした。');
  assert.equal(r.checked, 2);
  assert.equal(r.violations.length, 0);
});

test('試験日: 誤った日付は違反にする（試験日・合格発表・申込）', () => {
  assert.equal(dates('第二次検定（令和8年度は2026年10月5日実施）').violations.length, 1);
  assert.equal(dates('合格発表は令和9年1月9日の予定です。').violations.length, 1);
  assert.equal(dates('インターネット申込は2026年3月23日から4月7日までです。').violations.length, 1);
});

test('試験日: 範囲の後ろの日付は頭の年と説明語を引き継ぐ', () => {
  const r = dates('インターネット申込は2026年3月23日から4月6日までです。');
  assert.equal(r.checked, 2);
  assert.equal(r.violations.length, 0);
});

test('試験日: 表は見出しの語（合格発表）で意味づけ、行の日付を照合する', () => {
  const ok = dates('| 区分 | 合格発表 |\n|---|---|\n| 第一次検定 | 令和8年8月13日 |\n| 第二次検定 | 令和9年1月8日 |');
  assert.equal(ok.checked, 2);
  assert.equal(ok.violations.length, 0);
  const ng = dates('| 区分 | 合格発表 |\n|---|---|\n| 第一次検定 | 令和8年8月14日 |');
  assert.equal(ng.violations.length, 1);
});

test('試験日: 確認日・正本にない年・年が読めない日付は照合しない', () => {
  assert.equal(dates('公式ページは2026年9月22日に確認しました。試験は実施されます。').checked, 0);
  assert.equal(dates('令和7年度の第一次検定は2025年7月6日に実施されました。').checked, 0);
  const noYear = dates('合格発表は8月13日です。');
  assert.equal(noYear.checked, 0);
  assert.equal(noYear.skipped['年が読み取れない'], 1);
});

test('試験日: 申込の開始と締切を取り違えない（正本に開始が無い試験は開始日を照合しない）', () => {
  const r = dates('受験申込は2026年5月11日から6月10日までです。', 'rccm');
  assert.equal(r.violations.length, 0);
  assert.equal(r.checked, 1);
});

test('合格率: 正しい値は通し、違う値は違反にする', () => {
  assert.equal(rates('令和7年度の合格率は第一次43.1%・第二次38.9%でした。').violations.length, 0);
  const r = rates('令和7年度の合格率は第一次43.1%・第二次39.9%でした。');
  assert.equal(r.checked, 2);
  assert.equal(r.violations.length, 1);
  assert.equal(r.violations[0].stage, 'second');
});

test('合格率: 年度の書き方（令和・西暦年度・R）と小数桁の丸めを扱う', () => {
  assert.equal(rates('2024年度の第一次検定の合格率は44.4%です。').checked, 1);
  assert.equal(rates('R6の第一次検定の合格率は約44%です。').violations.length, 0);
  assert.equal(rates('令和6年度の第一次検定の合格率は45.4%です。').violations.length, 1);
  assert.equal(rates('令和5年度の合格率は40.9%です。', 'rccm').violations.length, 0);
});

test('合格率: 範囲・台・正本にない年度・年度なし・別資格の数字は照合しない', () => {
  assert.equal(rates('合格率は令和7年度で30〜40%台です。').checked, 0);
  assert.equal(rates('令和8年度の第一次検定の合格率は49.8%です。').checked, 0);
  assert.equal(rates('第一次検定の合格率は43.1%です。').checked, 0);
  assert.equal(rates('令和7年度の技術士第二次試験（建設部門）の合格率は9.3%です。').checked, 0);
  assert.equal(rates('令和7年度の第一次検定の合格基準は60%、合格率は43.1%です。').checked, 0);
});

test('合格率: 段階が読めない・筆記だけの数字は段階つき正本と照合しない', () => {
  assert.equal(rates('令和7年度の合格率は43.1%でした。').checked, 0);
  assert.equal(rates('令和7年度の建設部門の筆記試験の合格率は9.8%でした。', 'pe-construction').checked, 0);
  assert.equal(rates('令和7年度の建設部門の最終合格率は9.3%でした。', 'pe-construction').checked, 1);
});

test('合格率: 測量士と測量士補を取り違えない（文に無ければ記事の題名で決める）', () => {
  assert.equal(rates('令和8年の合格率は測量士24.2%、測量士補44.4%でした。', 'surveyor').violations.length, 0);
  assert.equal(rates('令和8年は合格率が44.4%でした。', 'surveyor', '測量士補の過去問').violations.length, 0);
  assert.equal(rates('令和8年は合格率が44.4%でした。', 'surveyor').checked, 0);
});

test('試験日: 正本が次の年度へ進んだあとも、明記した前年度の合格発表日と、自治体の採用試験の日は照合しない', () => {
  const next = { exams: { 'pipe-work-2': { year: 2027, events: { firstEarlyResult: ev('2027-07-06', 'result') } } } };
  const pipe = (text) => checkExamDates({ text, dir: 'pipe-work', calendar: next });
  assert.equal(pipe('令和8年度の合格発表は、1級・2級とも令和9年3月3日です。').checked, 0);
  assert.equal(pipe('令和9年度の合格発表は令和9年7月7日です。').violations.length, 1);
  assert.equal(dates('甲府市の土木職採用試験は令和7年度に3回（令和8年1月25日など）実施されました。').checked, 0);
});

test('検査本体: 現在の記事で照合が 0 件でなく、結果が出力に出る', async () => {
  const r = await run({ argv: [], quiet: true });
  assert.match(r.stdout, /試験日: 拾った \d+ 件 \/ 照合 [1-9]\d* 件/);
  assert.match(r.stdout, /合格率: 拾った \d+ 件 \/ 照合 [1-9]\d* 件/);
  assert.equal(r.code, 0, r.stderr);
});

test('合格率: 選択科目ごとの数字は部門全体の正本と照合しない', () => {
  const r = rates('科目別では、都市及び地方計画の最終合格率は令和7年度が10.6%です。', 'pe-construction');
  assert.equal(r.checked, 0);
  assert.equal(r.skipped['選択科目ごとの数字'], 1);
});
