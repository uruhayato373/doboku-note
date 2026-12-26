import AnswerRewriteClient from './AnswerRewriteClient';
import limitsConfig from '../../../../config/keiken-answer-sheet-limits.json';
import ToolPageShell from '@/components/tools/ToolPageShell';
import RelatedPages from '@/components/ui/RelatedPages/RelatedPages';
import { toolByHref } from '@/lib/tools';
import { toolMetadata } from '@/lib/tool-metadata';

const tool = toolByHref('/tools/answer-rewrite');
// 経験記述の解答欄の字数は config が正本（文字数チェッカーと同じ値をビルド時に読む）
const EXPERIENCE_MAX = limitsConfig.grades['civil-1'].limits.current2_q1.maxChars;

export const metadata = toolMetadata({
  path: '/tools/answer-rewrite',
  title: tool.title,
  description: '主任技士の小論文と1級土木の施工経験記述で、初稿と改稿を並べて文字数と変更箇所を確認する無料ツール。課題・理由・対策・結果などを自分で点検します。本文は保存も送信もしません。',
});

export default function AnswerRewritePage() {
  return (
    <ToolPageShell
      title={tool.title}
      lead="初稿と改稿を並べると、文字数と変えた箇所が表示されます。中身の良し悪しは、下の表で自分で点検します。点数や合否は出しません。"
    >
      <AnswerRewriteClient
        experienceMax={EXPERIENCE_MAX}
        related={
          <RelatedPages
            links={[
              { href: '/exam/concrete-chief-engineer/guide/essay', title: '主任技士 小論文の書き方', description: '4項目の組み立て方と自己点検の観点' },
              { href: '/exam/civil-construction-1/secondary/experience-writing-guide', title: '1級土木 施工経験記述の書き方', description: '解答欄の区切りと課題→対応の型' },
              { href: '/tools/keiken-charcount', title: '施工経験記述 文字数チェッカー', description: '級・設問ごとの解答欄の字数を確認' },
            ]}
          />
        }
      />
    </ToolPageShell>
  );
}
