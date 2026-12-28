import '../kakomon-quiz/print/print.css';
import WorksheetClient from './WorksheetClient';
import ToolPageShell from '@/components/tools/ToolPageShell';
import RelatedPages from '@/components/ui/RelatedPages/RelatedPages';
import { toolByHref } from '@/lib/tools';
import { toolMetadata } from '@/lib/tool-metadata';
import { READING_CONTAINER } from '@/components/layout/container';
import { CTA_STACK_CLASS } from '@/lib/cta-stack';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';
import { withNoteUtm } from '@/lib/note-utm';

const tool = toolByHref('/tools/gyoumu-worksheet');

// 書き方を読みたい人への note 導線。建設部門は無料の解説、上下水道部門は有料の模範例集（部門を明記し、価格は持たない）
const PLACEMENT = 'tools-gyoumu-worksheet';
const noteLink = (noteId: string) => ({
  href: withNoteUtm(`https://note.com/dobokunote/n/${noteId}`, 'magazine', { content: `${PLACEMENT}-${noteId}` }),
  target: '_blank',
  rel: NOTE_LINK_REL,
  'data-cta-label': `${PLACEMENT}-${noteId}`,
  'data-cta-placement': PLACEMENT,
  className: 'focus-ring card-surface-content block p-4 shadow-none transition-colors hover:border-(--accent)',
});

function CardText({ title, lead }: { title: string; lead: string }) {
  return (
    <>
      <div className="font-bold text-(--ink)">{title}</div>
      <div className="mt-1 text-sm text-(--ink-body)">{lead}</div>
      <div className="mt-1 text-sm text-(--accent)">note で内容を見る →</div>
    </>
  );
}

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
      <div className={`${READING_CONTAINER} pb-10 print:hidden`}>
        <div data-cta-stack className={`${CTA_STACK_CLASS} grid gap-3 sm:grid-cols-2`}>
          <a {...noteLink('na4f084f1ad6d')} data-cta="note-article">
            <CardText title="業務経歴票の書き方（建設部門）" lead="「業務内容の詳細」720字の作り方を読む（無料）" />
          </a>
          <a {...noteLink('n9c4694bf79c9')} data-cta="note">
            <CardText title="720字の模範例集（上下水道部門）" lead="上水道・下水道の架空の8例と、自分の業務への置き換え方" />
          </a>
        </div>
      </div>
    </ToolPageShell>
  );
}
