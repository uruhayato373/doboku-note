import LinkTile from '@/components/ui/LinkTile/LinkTile';
import MetaCard from '@/components/ui/MetaCard/MetaCard';
import ArticleThumbRow from '@/components/ui/ArticleThumbRow/ArticleThumbRow';
import type { DocMeta } from '@/lib/docs';
import { resolveNextSteps } from '@/lib/next-step';
import { getCardImage } from '@/lib/site-thumbnail';

/**
 * NextStepNav — guide（要点・概要）記事末の「この資格のほかの学習先」（本文の見出し「次のステップ」と重なるので 2026-12-27 に改名）。
 *
 * 要点をつかんだ読者を演習（過去問）・テキスト・分野へ送り、行き止まりを解消する。
 * リンク先はカテゴリページの sec-* アンカー（直前期 note CTA と同居＝回遊と収益導線が接続）。
 * クリックは MetaCard trackNav 経由で internal_nav_click（label=next-step）として計測される。
 * キャリア記事では呼び出し側で描画しない（転職導線と競合させない）。
 *
 * サムネイル: 行き先は節のアンカーで記事ではないので、節の代表の記事（next-step.ts の representativeDoc）の画像を添える。
 * 代表の記事が見つからない行は従来の文字だけのリンク。
 */
export default function NextStepNav({ category, docs = [], currentSlug, omit }: { category: string; docs?: readonly DocMeta[]; currentSlug?: string | undefined; omit?: string | undefined }) {
  // 上の「次に解く」（PrimaryNext）が同じ節の記事を出したときは、その節を重ねない
  const steps = resolveNextSteps(category, docs, currentSlug).filter((s) => !omit || s.doc?.slug !== omit);
  if (steps.length === 0) return null;
  return (
    <MetaCard ariaLabel="この資格のほかの学習先" trackNav="next-step" title="この資格のほかの学習先">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {steps.map((s) => (
          <li key={s.href}>
            {s.doc ? <ArticleThumbRow href={s.href} title={s.label} caption={s.hint} image={getCardImage(s.doc)} /> : <LinkTile href={s.href} title={s.label} description={s.hint} />}
          </li>
        ))}
      </ul>
    </MetaCard>
  );
}
