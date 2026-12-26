import '../kakomon-quiz/print/print.css';
import LessonSheetsClient from './LessonSheetsClient';
import ToolPageShell from '@/components/tools/ToolPageShell';
import { toolByHref } from '@/lib/tools';
import { toolMetadata } from '@/lib/tool-metadata';

const tool = toolByHref('/tools/lesson-sheets');

export const metadata = toolMetadata({
  path: '/tools/lesson-sheets',
  title: tool.title,
  description: '土木の新人研修（15分・コンクリートの打込み時間）と授業用の課題（測量の単位、盛土の施工手順）。生徒用と講師用を分けて白黒で印刷できます。利用できる範囲を明記しています。',
});

export default function LessonSheetsPage() {
  return (
    <ToolPageShell title={tool.title} lead="教材と用紙（生徒用・講師用）を選んで印刷します。氏名や回答は集めません。欠席した人は、生徒用を解いてから講師用で確認できます。" affiliate={false}>
      <LessonSheetsClient />
    </ToolPageShell>
  );
}
