import StudyPlanClient from './StudyPlanClient';
import ExamCalendarDownload, { type CalendarExam } from './ExamCalendarDownload';
import examCalendar from '../../../../config/exam-calendar.json';
import registry from '../../../../config/qualification-registry.json';
import ToolPageShell from '@/components/tools/ToolPageShell';
import RelatedPages from '@/components/ui/RelatedPages/RelatedPages';
import AffiliateSlot from '@/components/ui/AffiliateSlot/AffiliateSlot';
import { READING_CONTAINER } from '@/components/layout/container';
import { qualificationShortLabel } from '@/lib/qualification-names';
import { toolByHref } from '@/lib/tools';
import { toolMetadata } from '@/lib/tool-metadata';

const tool = toolByHref('/tools/study-plan');

// 試験日の正本は config/exam-calendar.json の events（確定日）。過ぎた日付を空欄にする判断は、閲覧した日で client がする
const events = examCalendar.exams;
const EXAMS = [
  { id: 'civil-1-first', label: `${qualificationShortLabel('civil-construction-1')} 第一次検定`, date: events['civil-construction-1'].events.first.date },
  { id: 'civil-1-second', label: `${qualificationShortLabel('civil-construction-1')} 第二次検定`, date: events['civil-construction-1'].events.second.date },
  { id: 'pe-first-stage', label: qualificationShortLabel('pe-first-stage'), date: events['pe-first-stage'].events.exam.date },
  { id: 'pe-construction', label: `${qualificationShortLabel('pe-construction')} 筆記`, date: events['pe-construction'].events.written.date },
  { id: 'pe-comprehensive', label: `${qualificationShortLabel('pe-comprehensive-management')} 筆記（必須）`, date: events['pe-comprehensive-management'].events.written.date },
  { id: 'concrete-engineer', label: qualificationShortLabel('concrete-engineer'), date: events['concrete-engineer'].events.exam.date },
  { id: 'other', label: 'その他の試験', date: '' },
];

// 展開中の資格だけを、資格の一覧と同じ順で出す
const CALENDAR_EXAMS: CalendarExam[] = registry.qualifications
  .filter((q) => q.portfolio === 'active' && q.id in events)
  .map((q) => {
    const exam = (events as unknown as Record<string, Omit<CalendarExam, 'id' | 'verifiedAt'> & { verification?: { checkedAt?: string } }>)[q.id]!;
    return { id: q.id, label: qualificationShortLabel(q.id), source: exam.source, verifiedAt: exam.verification?.checkedAt ?? examCalendar.verifiedAt, events: exam.events };
  });

export const metadata = toolMetadata({
  path: '/tools/study-plan',
  title: tool.title,
  description: '試験日・週の学習日数・1日の時間・復習に残す割合から、使える学習時間と今週の演習の目安を計算する無料ツール。計算の根拠を表示し、印刷できます。1級土木・技術士・コンクリート技士に対応。',
});

export default function StudyPlanPage() {
  return (
    <ToolPageShell
      title={tool.title}
      lead="試験日と使える時間から、残りの学習時間と今週の演習の目安を計算します。合格できるかの判定はしません。"
      affiliate={false}
    >
      <StudyPlanClient
        exams={EXAMS}
        related={
          <RelatedPages
            heading="学習の進め方"
            links={[
              { href: '/exam/civil-construction-1/guide/study-plan', title: '1級土木の勉強法', description: '第一次・第二次の学習計画' },
              { href: '/exam/pe-first-stage/guide/study-plan', title: '技術士第一次試験の勉強法', description: '過去問中心の逆算計画' },
              { href: '/exam/pe-construction/guide/gakushuu-jikan-schedule', title: '建設部門の勉強時間とスケジュール', description: '申込から筆記までの月単位の計画' },
              { href: '/exam/concrete-engineer/guide/study-plan', title: 'コンクリート技士の勉強法', description: '12週間の計画と分野別の学習順' },
            ]}
          />
        }
      />
      <div className={`${READING_CONTAINER} pb-10 print:hidden`}>
        <ExamCalendarDownload exams={CALENDAR_EXAMS} />
      </div>
      {/* 印刷には出さない */}
      <div className="print:hidden">
        <AffiliateSlot page={{ pageKind: 'tool' }} slot="tool-end" className={`${READING_CONTAINER} pb-10`} />
      </div>
    </ToolPageShell>
  );
}
