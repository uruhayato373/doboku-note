import CalcStepsClient from './CalcStepsClient';
import ToolPageShell from '@/components/tools/ToolPageShell';
import RelatedPages from '@/components/ui/RelatedPages/RelatedPages';
import { toolByHref } from '@/lib/tools';
import { toolMetadata } from '@/lib/tool-metadata';

const tool = toolByHref('/tools/calc-steps');

export const metadata = toolMetadata({
  path: '/tools/calc-steps',
  title: tool.title,
  description: 'コンクリートの配合計算・単位換算・測角・舗装の計算を、前提・式・数値・単位・丸めの順に1段ずつ解く無料演習。桁や単位を取り違えた段で理由を示し、その場でやり直せます。登録不要。',
});

export default function CalcStepsPage() {
  return (
    <ToolPageShell
      title={tool.title}
      lead="配合計算・単位換算・測角と読定・舗装の温度と締固めを、前提 → 式の選択 → 数値 → 単位 → 丸め の順に1段ずつ解きます。どの段で間違えたかが分かります。"
    >
      <CalcStepsClient
        related={
          <RelatedPages
            links={[
              { href: '/exam/concrete-engineer/textbook/mix-design', title: '配合設計の考え方', description: '要求性能から各材料の量を決める流れ' },
              { href: '/exam/concrete-engineer/primary/mix-design', title: '配合設計の演習問題', description: '技士の択一で配合計算を確かめる' },
              { href: '/exam/surveyor/guide/assistant-keisan', title: '測量士補の計算問題', description: '測角と読定の図と、計算の型' },
              { href: '/exam/pavement/guide/sentaku-hinshutsu', title: '舗装の選択問題', description: '合材と温度管理の場面の例題' },
            ]}
            toolsIndex="現場の計算ツールもまとめて使えます"
          />
        }
      />
    </ToolPageShell>
  );
}
