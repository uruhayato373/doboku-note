'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { computeStudyPlan, defaultExamDate, STUDY_ENTRIES } from '@/lib/study-plan.mjs';
import { todayJst } from '../../../../scripts/lib/jst-date.mjs';
import Button from '@/components/ui/Button/Button';
import { TOOL_INPUT, ToolField, ToolLayout, ToolNotice, ToolPanel, ToolResultValue, ToolSources } from '@/components/tools/ToolParts';

interface Exam {
  readonly id: string;
  readonly label: string;
  readonly date: string;
}

export default function StudyPlanClient({ exams, related }: { exams: readonly Exam[]; related?: ReactNode }) {
  // 今日の日付は閲覧する端末で決める（静的ページのビルド日を使わない）
  const [today, setToday] = useState('');
  const [examId, setExamId] = useState(exams[0]!.id);
  const [examDate, setExamDate] = useState('');
  const [daysPerWeek, setDaysPerWeek] = useState('5');
  const [hoursPerDay, setHoursPerDay] = useState('1');
  const [reviewPercent, setReviewPercent] = useState('30');

  const choose = (id: string, date: string) => {
    const exam = exams.find((e) => e.id === id);
    if (!exam) return;
    setExamId(id);
    setExamDate(defaultExamDate(exam.date, date));
  };

  useEffect(() => {
    const now = todayJst();
    const asked = new URLSearchParams(window.location.search).get('exam');
    const exam = exams.find((e) => e.id === asked) ?? exams[0]!;
    setToday(now);
    setExamId(exam.id);
    setExamDate(defaultExamDate(exam.date, now));
  }, [exams]);

  const selected = exams.find((e) => e.id === examId)!;
  const unknown = today !== '' && examId !== 'other' && defaultExamDate(selected.date, today) === '';
  const plan = today && examDate ? computeStudyPlan({ examDate, today, daysPerWeek, hoursPerDay, reviewPercent }) : null;

  const entries = (STUDY_ENTRIES as Record<string, readonly { href: string; label: string }[]>)[examId];

  const number = (id: string, label: string, value: string, set: (v: string) => void) => (
    <ToolField id={id} label={label}>
      <input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} onChange={(e) => set(e.target.value)} className={TOOL_INPUT} />
    </ToolField>
  );

  return (
    <ToolLayout>
      <ToolPanel className="print:hidden">
        <div className="grid gap-4 sm:grid-cols-2">
          <ToolField id="exam" label="試験">
            <select id="exam" value={examId} onChange={(e) => choose(e.target.value, today)} className={TOOL_INPUT}>
              {exams.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
            </select>
          </ToolField>
          <ToolField
            id="exam-date"
            label="試験日"
            note={unknown ? <p className="mt-1 text-sm text-(--ink-body)">次の試験日は、このサイトで確定日として登録していません。公式の案内で確かめて入力してください。</p> : undefined}
          >
            <input id="exam-date" type="date" value={examDate} min={today || undefined} onChange={(e) => setExamDate(e.target.value)} className={TOOL_INPUT} />
          </ToolField>
          {number('days', '週の学習日数（0〜7日）', daysPerWeek, setDaysPerWeek)}
          {number('hours', '1日の時間（時間・16まで）', hoursPerDay, setHoursPerDay)}
          {number('review', '復習に残す割合（0〜100%）', reviewPercent, setReviewPercent)}
        </div>
      </ToolPanel>

      <ToolPanel spaced>
        <div aria-live="polite">
          {!plan && <p className="text-sm text-(--ink-body)">試験日を入力すると計算します。</p>}
          {plan && !plan.ok && (
            <ToolNotice tone="danger"><ul>{plan.errors.map((e) => <li key={e}>{e}</li>)}</ul></ToolNotice>
          )}
          {plan?.ok && (
            <div>
              <p className="hidden text-sm text-(--ink) print:block">{selected.label}・試験日 {examDate}</p>
              <div className="grid grid-cols-2 gap-4">
                <ToolResultValue label="試験までの残り">{plan.remainingDays}日</ToolResultValue>
                <ToolResultValue label="使える時間">約{plan.totalHours}時間</ToolResultValue>
                <ToolResultValue label="今週の演習の目安">約{plan.weekPracticeHours}時間</ToolResultValue>
                <ToolResultValue label="今週の復習">約{plan.weekReviewHours}時間</ToolResultValue>
              </div>
              {plan.remainingDays === 0 && <ToolNotice className="mt-4">今日が試験日です。新しい学習時間は計算しません。</ToolNotice>}
              {plan.remainingDays > 0 && plan.totalHours === 0 && <ToolNotice className="mt-4">学習する時間が0です。週の日数と1日の時間を確かめてください。</ToolNotice>}
              <h2 className="mt-5 font-bold text-(--ink)">計算の根拠</h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-(--ink-body)">
                {plan.basis.map((line) => <li key={line}>{line}</li>)}
              </ul>
              <Button variant="secondary" className="mt-4 print:hidden" onClick={() => window.print()}>印刷する</Button>
            </div>
          )}
        </div>
        {entries && (
          <div className="mt-5 print:hidden">
            <h2 className="font-bold text-(--ink)">{selected.label}の演習を始める</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6">
              {entries.map((e) => (
                <li key={e.href}><Link href={e.href} prefetch={false} className="text-(--accent) underline">{e.label}</Link></li>
              ))}
            </ul>
          </div>
        )}
      </ToolPanel>

      <div className="print:hidden">
        <ToolSources title="この計算の前提">
          <li>今週は今日からの7日間（試験まで7日未満ならその日数）です。端数は小数第1位に丸めます。</li>
          <li>「演習」は使える時間から復習の分を引いた残りです。内容の配分は学習の進め方の記事を参考にしてください。</li>
          <li>試験日の既定値はこのサイトが公式の案内で確かめた日付です。受験の前に公式の案内を確認してください。</li>
        </ToolSources>
        {related}
      </div>
    </ToolLayout>
  );
}
