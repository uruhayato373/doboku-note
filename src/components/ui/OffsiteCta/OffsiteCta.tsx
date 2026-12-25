import type { OffsiteCtaItem, OffsiteChannel } from '@/lib/offsite-cta';
import { AFFILIATE_LINK_REFERRER_POLICY, AFFILIATE_LINK_REL, AffiliatePrBadge, TrackingPixel } from '@/components/ui/AffiliateParts';
import { COCONALA_A8_PIXEL } from '@/config/affiliate-creatives';
import { CTA_STACK_CLASS } from '@/lib/cta-stack';

/**
 * OffsiteCta — 記事末尾に出す外部チャネル（ココナラ）導線カード。
 * 配線・出し分けは offsite-cta.ts（slug → listed 商品）に一任し、ここは描画のみ。
 * ココナラは自社出品だが A8 の商品リンク経由（会員登録 ¥100）なので、affiliate=true の項目に
 * PR 表記と rel=sponsored を付け、A8 計測ピクセルを 1 ページ 1 発だけ置く（2026-09-24〜）。
 * クリックは data-cta="coconala" を AnalyticsProvider が計測する。
 */
const CHANNEL_LABEL: Record<OffsiteChannel, string> = {
  coconala: 'ココナラ',
};

export default function OffsiteCta({
  items,
}: {
  readonly items: readonly OffsiteCtaItem[];
}) {
  if (!items.length) return null;
  // 幅は転職の横長バナーとそろえ（cta-stack.ts）、上に見出しは付けない。1 件のときは全幅、2 件以上で 2 列。
  // スマホで 2 件以上のときは 1 枚の枠に行を並べる（主任技士の資格トップで、2 枚のカードが受験ガイドを画面外へ押し下げていた）
  const grouped = items.length > 1;
  return (
    <div data-cta-stack className={`${CTA_STACK_CLASS} mt-8`}>
      <ul className={grouped ? 'grid max-sm:divide-y max-sm:divide-(--rule-soft) max-sm:rounded-card-content max-sm:border max-sm:border-(--rule-soft) max-sm:bg-(--accent-fill) sm:grid-cols-2 sm:gap-3' : 'grid gap-3'}>
        {items.map((it) => (
          <li key={it.trackLabel}>
            <a
              href={it.href}
              target="_blank"
              rel={it.affiliate ? AFFILIATE_LINK_REL : 'noopener nofollow'}
              referrerPolicy={it.affiliate ? AFFILIATE_LINK_REFERRER_POLICY : undefined}
              data-cta={it.channel}
              data-cta-label={it.trackLabel}
              data-cta-placement="article-end-offsite"
              className={`group h-full rounded-card-content border border-(--rule-soft) bg-(--accent-fill) px-4 py-3.5 transition-colors hover:border-(--accent) ${grouped ? 'block max-sm:border-transparent max-sm:py-3 sm:flex sm:flex-col' : 'flex flex-col'}`}
            >
              <span className={`flex items-center gap-1.5 ${grouped ? 'max-sm:float-right max-sm:ml-2 sm:mb-1.5' : 'mb-1.5'}`}>
                <span className="inline-flex w-fit items-center rounded-full border border-(--rule-soft) px-2 py-0.5 text-px-11 font-semibold text-(--ink-body)">
                  {CHANNEL_LABEL[it.channel]}
                </span>
                {it.affiliate && <AffiliatePrBadge />}
              </span>
              <span className="text-sm leading-6 text-ink-body">{it.catch}</span>
              <span className={`block ${grouped ? 'max-sm:mt-1 sm:mt-2' : 'mt-2'}`}>
                <span className="min-w-0 text-px-14 font-bold text-(--accent) group-hover:underline">
                  {it.shortTitle}
                  <span aria-hidden className="ml-0.5 transition-transform group-hover:translate-x-0.5">
                    ›
                  </span>
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
      {/* A8 ココナラの計測ピクセル。ページ内で OffsiteCta は 1 回だけ描画されるので、ここで 1 発に限る。 */}
      <TrackingPixel src={items.some((it) => it.affiliate) ? COCONALA_A8_PIXEL : undefined} />
    </div>
  );
}
