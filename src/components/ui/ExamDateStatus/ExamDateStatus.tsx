import calendar from '../../../../config/exam-calendar.json';
import { examYearLabel } from '@/lib/exam-year.mjs';
import { fiscalYearOf, type AnnouncementInput } from '@/lib/exam-announcement';
import ExamDateStatusView from './ExamDateStatusView';

type Event = { label: string; date: string; kind: string; status?: AnnouncementInput['status'] };
type Exam = { source: string; events: Record<string, Event>; periods?: Record<string, { label: string; window: string }> };

/**
 * 記事に日付を手書きせず、試験日程の台帳から「発表・締切の案内」を出す。
 * year は記事が扱う年度のコード（r08）。台帳が翌年度の日付に替わったら、翌年の日付を出さず「過ぎています」に切り替える。
 * upcoming は直前・当日だけ、past は日付を過ぎた後だけに足す文（延期・未確認と JavaScript 無効では出さない）。
 */
export default function ExamDateStatus({ exam, event, year, upcoming, past }: { exam: string; event: string; year: string; upcoming?: string; past?: string }) {
  const entry = (calendar.exams as unknown as Record<string, Exam>)[exam];
  const dated = entry?.events[event];
  const period = entry?.periods?.[event];
  if (!entry || (!dated && !period)) throw new Error(`試験日程の台帳に ${exam}.${event} が無い`);
  const replaced = dated !== undefined && fiscalYearOf(dated.date) > 2018 + Number(year.slice(1));
  const input: AnnouncementInput = replaced
    ? { kind: dated.kind === 'application' ? 'deadline' : 'result', label: dated.label, replacedYearLabel: examYearLabel(year) }
    : dated
    ? { kind: dated.kind === 'application' ? 'deadline' : 'result', label: dated.label, date: dated.date, status: dated.status }
    : { kind: 'result', label: period!.label, window: period!.window };
  return <ExamDateStatusView input={input} source={entry.source} upcoming={upcoming} past={past} />;
}
