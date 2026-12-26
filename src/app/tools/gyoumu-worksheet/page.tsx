import '../kakomon-quiz/print/print.css';
import WorksheetClient from './WorksheetClient';
import ToolPageShell from '@/components/tools/ToolPageShell';
import RelatedPages from '@/components/ui/RelatedPages/RelatedPages';
import { toolByHref } from '@/lib/tools';
import { toolMetadata } from '@/lib/tool-metadata';

const tool = toolByHref('/tools/gyoumu-worksheet');

export const metadata = toolMetadata({
  path: '/tools/gyoumu-worksheet',
  title: tool.title,
  description: '技術士の受験申込で書く「業務内容の詳細」を、経験の棚卸し・役割・工夫・成果・面接で聞かれそうな点の順に整理する記入式ワーク。架空の記入例と印刷用紙つき。入力は端末の外へ送りません。',
});

export default function GyoumuWorksheetPage() {
  return (
    <ToolPageShell
      title={tool.title}
      lead="申込書の720字を書く前に、経験を5つの欄で整理します。空欄のまま印刷して手書きもできます。入力は保存も送信もしないので、ページを閉じると消えます。"
    >
      <WorksheetClient
        related={<RelatedPages links={[
          { href: '/exam/pe-construction/guide/gyoumu-keireki-hyou', title: '業務経歴票の書き方' },
          { href: '/tools/oral-practice', title: '口頭試験の模擬面接' },
        ]} />}
      />
    </ToolPageShell>
  );
}
