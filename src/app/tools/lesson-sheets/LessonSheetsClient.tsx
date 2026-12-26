'use client';

import { useState } from 'react';
import Link from 'next/link';
import { LESSONS, USAGE_TERMS } from '@/lib/lesson-sheets.mjs';
import Button from '@/components/ui/Button/Button';
import { TOOL_LABEL, ToolLayout, ToolNotice, toolChoiceClass } from '@/components/tools/ToolParts';

export default function LessonSheetsClient() {
  const [lessonId, setLessonId] = useState(LESSONS[0]!.id);
  const [teacher, setTeacher] = useState(false);
  const lesson = LESSONS.find((l) => l.id === lessonId) ?? LESSONS[0]!;

  return (
    <ToolLayout>
      <p className={TOOL_LABEL}>教材</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {LESSONS.map((l) => (
          <button key={l.id} type="button" aria-pressed={l.id === lesson.id} onClick={() => setLessonId(l.id)} className={toolChoiceClass(l.id === lesson.id)}>
            {l.label}: {l.title}
          </button>
        ))}
      </div>
      <p className={`${TOOL_LABEL} mt-4`}>用紙</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" aria-pressed={!teacher} onClick={() => setTeacher(false)} className={toolChoiceClass(!teacher)}>生徒用</button>
        <button type="button" aria-pressed={teacher} onClick={() => setTeacher(true)} className={toolChoiceClass(teacher)}>講師用（解答と解説）</button>
      </div>
      <Button type="button" onClick={() => window.print()} className="mt-4">この用紙を印刷する</Button>

      <section data-print-root aria-label="印刷する用紙" className="mt-6 rounded-card-content border border-(--rule) p-4 text-sm leading-7 text-(--ink-body) print:border-0 print:p-0">
        <h2 className="text-base font-bold text-(--ink)">{lesson.label}: {lesson.title}（{teacher ? '講師用' : '生徒用'}）</h2>
        <p className="mt-2">ねらい: {lesson.goal}</p>
        <p className="mt-2">{lesson.premise}</p>

        {teacher && (
          <>
            <p className={`${TOOL_LABEL} mt-4`}>進め方</p>
            <ul className="list-disc pl-5">{lesson.timetable.map((t) => <li key={t}>{t}</li>)}</ul>
          </>
        )}

        <ol className="mt-4 list-decimal space-y-3 pl-5">
          {lesson.questions.map((item) => (
            <li key={item.q} className="break-inside-avoid">
              <p>{item.q}</p>
              {teacher ? (
                <p className="mt-1 border-l-4 border-(--rule) pl-3"><strong>解答: {item.a}</strong><br />{item.why}</p>
              ) : (
                <div className="mt-1 h-16 border border-(--rule)" aria-hidden="true" />
              )}
            </li>
          ))}
        </ol>

        <p className={`${TOOL_LABEL} mt-4`}>受講後の確認</p>
        <ul className="list-none">{lesson.check.map((c) => <li key={c}>□ {c}</li>)}</ul>

        {lesson.source && <p className="mt-4 text-xs">根拠: {lesson.source.label}（doboku-note.com{lesson.source.href}）</p>}
        <p className="mt-2 text-xs">利用できる範囲: {USAGE_TERMS}</p>
        <p className="text-xs">出典: doboku-note.com/tools/lesson-sheets（学習用の架空の課題です。実際の施工は契約図書と現場の指示に従ってください）</p>
      </section>

      <ToolNotice className="mt-4">この用紙の利用条件は、サイトの<Link className="text-(--accent) underline" href="/terms">利用規約</Link>の例外として、上の「利用できる範囲」に限り認めるものです。</ToolNotice>
      <ul className="mt-4 list-disc pl-5 text-sm leading-7">
        {lesson.source && <li><Link className="text-(--accent) underline" href={lesson.source.href}>{lesson.source.label}</Link></li>}
        {lesson.review.map((r) => <li key={r.href}><Link className="text-(--accent) underline" href={r.href}>復習: {r.title}</Link></li>)}
      </ul>
    </ToolLayout>
  );
}
