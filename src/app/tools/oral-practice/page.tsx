import OralPracticeClient from './OralPracticeClient';
import ToolPageShell from '@/components/tools/ToolPageShell';
import RelatedPages from '@/components/ui/RelatedPages/RelatedPages';
import { TRACKS } from '@/lib/oral-practice.mjs';
import { toolByHref } from '@/lib/tools';
import { toolMetadata } from '@/lib/tool-metadata';

const tool = toolByHref('/tools/oral-practice');

export const metadata = toolMetadata({
  path: '/tools/oral-practice',
  title: tool.title,
  description: '技術士の口頭試験を、質問→回答→掘り下げ→振り返りの順に練習する無料ツール。建設部門と総合技術監理部門の各3問。時間を計れます。録音もマイクも使いません。',
});

export default function OralPracticePage() {
  return (
    <ToolPageShell
      title={tool.title}
      lead="声に出して答える練習です。質問 → 回答 → 掘り下げの質問 → 振り返り の順に進みます。録音もマイクも使いません。"
    >
      <OralPracticeClient related={<RelatedPages links={TRACKS.map((t) => t.article)} />} />
    </ToolPageShell>
  );
}
