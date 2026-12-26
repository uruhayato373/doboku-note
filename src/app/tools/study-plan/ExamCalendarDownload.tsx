'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { buildIcs, cancelledLabel, upcomingEvents } from '@/lib/exam-ics.mjs';
import { hubCategory, nextSteps } from '@/lib/exam-next-steps.mjs';
import { examHubPath } from '@/lib/route-paths';
import { SITE_ORIGIN } from '@/config/site-identity.mjs';
import { todayJst } from '../../../../scripts/lib/jst-date.mjs';
import Button from '@/components/ui/Button/Button';
import { TOOL_INPUT, ToolField, ToolPanel } from '@/components/tools/ToolParts';

export interface CalendarExam {
  id: string;
  label: string;
  source: string;
  verifiedAt: string;
  events: Record<string, { label: string; date?: string; kind?: string; status?: string }>;
}

const WEEKDAYS = '日月火水木金土';
const formatDate = (date: string) => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${y}年${m}月${d}日（${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}）`;
};

/** 公表済みの日程を並べ、端末のカレンダーへ入れる予定ファイルを保存する。登録・通知・送信はしない */
export default function ExamCalendarDownload({ exams }: { exams: CalendarExam[] }) {
  const [examId, setExamId] = useState(exams[0]?.id ?? '');
  // 「今日以降」は閲覧した日で決める（静的出力の日付で固定しない）
  const [today, setToday] = useState('');
  useEffect(() => setToday(todayJst()), []);
  const exam = exams.find((e) => e.id === examId) ?? exams[0];
  if (!exam) return null;
  const events = today ? upcomingEvents(exam, today) : [];

  const steps = nextSteps(exam.id, examHubPath(hubCategory(exam.id)));
  const hasCancelled = events.some((e) => cancelledLabel(e.status));

  const save = () => {
    const linked = events.map((e) => {
      const step = steps[e.kind as keyof typeof steps];
      return step ? { ...e, page: `${SITE_ORIGIN}${step.href}` } : e;
    });
    const blob = new Blob([buildIcs({ examId: exam.id, examLabel: exam.label, source: exam.source, verifiedAt: exam.verifiedAt, events: linked })], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${exam.id}-exam-calendar.ics`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <ToolPanel spaced className="print:hidden">
      <h2 className="mb-4 text-lg font-bold text-(--ink)">試験の予定を端末のカレンダーに入れる</h2>
      <ToolField id="calendar-exam" label="試験">
        <select id="calendar-exam" className={TOOL_INPUT} value={exam.id} onChange={(e) => setExamId(e.target.value)}>
          {exams.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </select>
      </ToolField>
      {today && events.length === 0 && (
        <p className="mt-4 text-sm leading-6 text-(--ink-body)">次の日程はまだ登録していません。公式の案内で確かめてください。</p>
      )}
      {events.length > 0 && (
        <>
          <ul className="mt-4 divide-y divide-(--rule-soft) text-sm leading-6 text-(--ink-body)">
            {events.map((e) => (
              <li key={e.id} className="py-2"><span className="block font-bold text-(--ink)">{formatDate(e.date)}</span>{cancelledLabel(e.status) && <strong>【{cancelledLabel(e.status)}】</strong>}{e.label}</li>
            ))}
          </ul>
          {hasCancelled && <p className="mt-3 text-sm leading-6 text-(--ink-body)">中止・延期の日は、予定ファイルに「取消」として入ります。取り込んでも予定が消えないアプリでは、手で削除してください。</p>}
          <Button className="mt-4" onClick={save}>予定ファイルを保存（{events.length}件）</Button>
        </>
      )}
      <h3 className="mt-5 font-bold text-(--ink)">次の行き先（登録は要りません）</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6">
        {Object.values(steps).map((s) => (
          <li key={s.label}><Link href={s.href} prefetch={false} className="text-(--accent) underline">{s.label}</Link></li>
        ))}
      </ul>
      <p className="mt-3 text-xs leading-5 text-(--ink-muted)">
        {exam.verifiedAt} に<a href={exam.source} target="_blank" rel="noopener noreferrer" className="text-(--accent) underline">公式の案内</a>で確認した日程です。
        保存したファイルを開くと、終日の予定として取り込めます。日程が変わったときは、もう一度保存して開くと同じ予定が更新されます（更新のしかたはカレンダーのアプリによって違います）。
      </p>
    </ToolPanel>
  );
}
