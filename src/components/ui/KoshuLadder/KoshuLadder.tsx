import { NoteCtaLink } from '@/components/ui/NoteImageCta/NoteImageCta';
import { CTA_STACK_WIDTH } from '@/lib/cta-stack';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';
import { resolveKoshuRungs } from '@/lib/civil2-koshu-ladder';

interface KoshuLadderProps {
  /** 計測ラベルの接頭辞（記事 slug 由来の utm_content）。 */
  readonly utmPrefix: string;
  /** 無料の答案1例への導線。例文ページ自身なら本文の見出し、案内記事なら例文ページ。 */
  readonly freeHref: string;
  readonly freeLabel: string;
  /** 「全部」の段（二次まるごと・直前パック）の案内先。 */
  readonly bundleHref?: string | undefined;
  readonly bundleLabel?: string | undefined;
}

/**
 * KoshuLadder — 2級土木 施工経験記述の工種別パックを「工種 → 悩み → 無料の答案1例 → 教材」の段で見せる（DN-0971）。
 * 自分の工種だけを選ぶ段と、全部まとめて揃える段を分け、どちらから入っても無料の例を先に読める順にする。
 * 配線は magazine-placement.ts の ResolvedPlacement.koshuLadder。パックの価格・公開状態は note-magazines が決める。
 */
export default function KoshuLadder({ utmPrefix, freeHref, freeLabel, bundleHref, bundleLabel }: KoshuLadderProps) {
  const rungs = resolveKoshuRungs(utmPrefix);
  if (rungs.length === 0) return null;
  return (
    <section aria-labelledby="koshu-ladder-heading" data-cta-stack className={`not-prose mb-8 ${CTA_STACK_WIDTH} card-surface-content p-4 sm:p-5`}>
      <h2 id="koshu-ladder-heading" className="text-lg font-bold leading-snug text-(--ink)">自分の工種の答案を探す</h2>
      <ol className="mt-3 space-y-1 text-sm leading-relaxed text-(--ink-body)">
        <li><span className="font-bold text-(--ink)">1. 工種を選ぶ</span> 自分が経験した工事に近いものを下から選びます。</li>
        <li>
          <span className="font-bold text-(--ink)">2. 無料の答案1例で確かめる</span> 
          <a href={freeHref} className="font-bold text-(--accent) underline">{freeLabel}</a>
        </li>
        <li><span className="font-bold text-(--ink)">3. 足りなければ同じ工種の教材へ</span> 工種ごとの完成答案を note で読めます。</li>
      </ol>
      <ul className="mt-4 divide-y divide-(--rule-soft) border-t border-(--rule-soft) dark:divide-(--rule) dark:border-(--rule)">
        {rungs.map((rung) => (
          <li key={rung.magazineId}>
            <NoteCtaLink
              href={rung.href}
              trackLabel={rung.trackLabel}
              placement="koshu-ladder"
              className="group flex min-h-11 items-center justify-between gap-3 border-0 py-3 shadow-none no-underline! hover:shadow-none"
            >
              <span className="min-w-0">
                <span className="block text-sm font-bold text-(--ink)">{rung.koshu}</span>
                <span className="mt-0.5 block text-px-13 leading-relaxed text-(--ink-body)">{rung.trouble}</span>
                {rung.price && <span className="mt-0.5 block text-px-13 text-(--ink-body)">{rung.price}</span>}
              </span>
              <span aria-hidden="true" className="shrink-0 text-sm font-bold text-(--accent)">→</span>
            </NoteCtaLink>
          </li>
        ))}
      </ul>
      {bundleHref && bundleLabel && (
        <p className="mt-4 border-t border-(--rule-soft) pt-3 text-sm leading-relaxed text-(--ink-body) dark:border-(--rule)">
          <span className="font-bold text-(--ink)">全部まとめて揃えるなら</span> 
          <a href={bundleHref} target="_blank" rel={NOTE_LINK_REL} data-cta="note" data-cta-label={`koshu-ladder-bundle:${utmPrefix}`} data-cta-placement="koshu-ladder" className="font-bold text-(--accent) underline">{bundleLabel}</a>
        </p>
      )}
    </section>
  );
}
