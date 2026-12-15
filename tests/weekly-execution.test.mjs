import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weeklyExecution } from '../scripts/checks/check-weekly-execution.mjs';

const data = {
  today: '2026-12-30', entries: [],
  text: '## 🔴 高\n### [DN-2001] 訂正\nタグ: [時期:2026-12..2027-01] [期日:2027-01-01]\n',
  plan: '# 週間計画 — 2026-W53\n## 手動キュー（別PC）\n| DN-2000・DN-2001 | 照合 | 当方 |\n',
  config: { targets: [{ qualification: 'surveyor', examEvent: 'exam', productionStartWeeks: 16, ctaSwitchWeeks: 8, peakFromWeeks: 6, peakToWeeks: 0, judgmentDaysAfter: 14 }] },
  exams: { exams: { surveyor: { events: { exam: { date: '2026-12-17' } } } } },
};
const marker = 'revenue-calendar:surveyor/exam:judgment';
const plan = data.plan + '## 定常運用\n| ' + marker + ' | 販売を判定 |\n';

test('年をまたぐ週の手動案件と試験後の判定を正本から突合する', () => {
  const r = weeklyExecution({ ...data, plan });
  assert.deepEqual(r.issues, []);
  assert.deepEqual(r.rows.map(x => x.id), ['DN-2001', marker]);
  assert.deepEqual(weeklyExecution(data).issues, ['計画に未記載 ' + marker + ' 2026-12-31']);
});

test('除外欄、別の列、部分一致、古い週は掲載に数えない', () => {
  const r = weeklyExecution({ ...data, plan: plan.replace('W53', 'W52').replace('DN-2001 | 照合', 'DN-20010 | DN-2001') + '## 今週やらないこと\n| DN-2001 | 後日 |' });
  assert.equal(r.issues.length, 2);
  assert.match(r.issues.join(), /未記載 DN-2001 /);
});

test('週末の翌週計画では未完の期日と期限を迎えた効果確認を落とさない', () => {
  const entries = [{ id: 'DN-1000', outcome: 'done', task: 'テスト', at: '2026-12-22', effectDue: '2027-01-02' }];
  const r = weeklyExecution({ ...data, today: '2027-01-02', plan: plan.replace('2026-W53','2027-W01'), entries });
  assert.equal(r.week,'2027-W01');
  assert.deepEqual(r.issues, ['期日超過 DN-2001 2027-01-01', '効果判定待ち DN-1000 2027-01-02']);
  const reviewed = weeklyExecution({ ...data, today: '2027-01-02', plan, entries: [...entries, { id:'DN-1000', outcome:'reviewed', at:'2027-01-02' }] });
  assert.deepEqual(reviewed.issues, ['期日超過 DN-2001 2027-01-01']);
});

test('個別案件と定常運用を違う表に置いた場合や出口が空の行は数えない', () => {
  const wrong = plan.replace('手動キュー', '定常運用').replace('販売を判定', ' ');
  assert.equal(weeklyExecution({ ...data, plan: wrong }).issues.length, 2);
  assert.deepEqual(weeklyExecution({ ...data, next: true, plan }).issues, ['週間計画の対象週を確認 2027-W01']);
});

test('台帳が空、試験日がない、起点が空なら検査不成立', () => {
  for (const patch of [{text:''},{exams:{}},{config:{targets:[]}}]) assert.throws(() => weeklyExecution({...data,...patch}));
});
