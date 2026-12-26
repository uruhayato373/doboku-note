import calendar from '../../../../config/exam-calendar.json';
import { fiscalYearOf } from '@/lib/exam-announcement';
import { checkResultNext, type ResultNextInput } from '@/lib/result-next';
import ResultNextView from './ResultNextView';

type Exams = Record<string, { events: Record<string, { date: string }>; periods?: Record<string, { window: string }> }>;

/** 解答速報の採点の節の後に置く。発表日は試験日程の台帳から引く（台帳が翌年度に替わったら、この年度の発表は過ぎている） */
export default function ResultNext({ exam, event, ...input }: ResultNextInput & { exam: string; event: string }) {
  const entry = (calendar.exams as unknown as Exams)[exam];
  const date = entry?.events[event]?.date ?? null;
  if (!entry || (!date && !entry.periods?.[event])) throw new Error(`ResultNext: 試験日程の台帳に ${exam}.${event} が無い`);
  const checked = checkResultNext(input);
  const replaced = date !== null && fiscalYearOf(date) > 2018 + Number(checked.id.slice(-2));
  return <ResultNextView {...checked} resultDate={replaced ? '0000-00-00' : date} />;
}
