import { getMagazine, type MagazineId } from "@/lib/note-magazines";
import NoteStudyCard from "@/components/ui/NoteStudyCard/NoteStudyCard";
import NoteImageCta from "@/components/ui/NoteImageCta/NoteImageCta";
import { noteCtaImage } from "@/lib/note-cta-images";
import Image from "next/image";
import MagazineBadge from "@/components/ui/MagazineBadge/MagazineBadge";
import { materialIdentity } from "@/lib/material-identity";
import { brandOf } from "@/lib/exam-brand";
import { NOTE_LINK_REL } from "@/lib/external-link-rel";
import { CTA_STACK_WIDTH } from '@/lib/cta-stack';

interface MagazineInlineCardProps {
  readonly url: string;
  readonly title: string;
  readonly description: string;
  /** 資格別ブランド背景（cta-bg イラスト）の解決に使う magazine id。 */
  readonly magazineId: string;
  readonly badge: string;
  /** GA4 クリック計測ラベル（通常は utm_content）。AnalyticsProvider のデリゲートリスナーが拾う。 */
  readonly trackLabel?: string;
  /** GA4 の配置別集計。 */
  readonly placement?: string;
}

/**
 * MagazineInlineCard — 記事本文中に置く magazine 訴求カード（横長レイアウト）。
 *
 * 画像左（資格別ブランドイラスト＝cta-bg）＋ テキスト右。文言は props（SoT 解決済み）で完結し、
 * 焼き込みカバー画像（旧 imageUrl）には依存しない。イラスト無し資格はテーマ色ベタ塗りにフォールバック。
 *
 * 使い分け:
 * - MagazineHeroCta: 画像中心のヒーローバナー。単体で強く売る面（中間 CTA・MDX 本文中の既定）
 * - MagazineInlineCard: 横長。同一記事に何枚も並べる列挙用（`<MagazineCard variant="inline">`）
 * - HubCtaBanner: 記事末尾・サイドバー・カテゴリ hub の「もくじ」タイル（商品単体ではない）
 */
export default function MagazineInlineCard({
  url,
  title,
  description,
  magazineId,
  badge,
  trackLabel,
  placement = "article-body",
}: MagazineInlineCardProps) {
  const image = noteCtaImage(magazineId, 'body');
  const brand = brandOf(magazineId);
  const identity = materialIdentity(magazineId);
  const ctaLabel = `${magazineId}:${trackLabel ?? "unknown"}`;
  const textCard = (
    <a
      href={url}
      target="_blank"
      rel={NOTE_LINK_REL}
      data-cta="note"
      data-cta-label={ctaLabel}
      data-cta-placement={placement}
      className={`card-surface-content focus-ring not-prose group my-6 block no-underline! ${CTA_STACK_WIDTH} overflow-hidden hover:shadow-card-hover hover:border-brand dark:hover:border-brand transition-shadow`}
    >
      <div className="flex min-h-[112px] flex-row">
        <div className="relative aspect-6/5 w-24 shrink-0 self-center overflow-hidden bg-(--bg) sm:w-[180px]">
          {brand.ctaBg ? (
            <Image
              src={brand.ctaBg}
              alt=""
              fill
              className="object-cover group-hover:scale-105 transition-transform duration-300"
              sizes="(max-width: 640px) 96px, 180px"
            />
          ) : (
            <div className="absolute inset-0" style={{ background: `var(${brand.themeVar})` }} />
          )}
          <MagazineBadge>{badge}</MagazineBadge>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center p-3 sm:p-4">
          {identity && <div className="mb-0.5 text-xs font-bold text-(--ink-body)">{identity.audience}</div>}
          <div className="text-px-14 sm:text-px-15 font-bold text-ink-strong leading-tight group-hover:text-brand-deep dark:group-hover:text-brand transition-colors line-clamp-2">
            {title}
          </div>
          <p className="mt-1 text-px-12 sm:text-px-13 leading-snug text-ink-body line-clamp-2 sm:line-clamp-3">
            {description}
          </p>
          <div className="mt-1 text-px-12 text-(--ink-body)">{identity ? `${identity.form}・` : ''}<span className="font-bold text-(--accent)">note で内容を見る →</span></div>
        </div>
      </div>
    </a>
  );
  const control = textCard;
  if (!image || placement === "article-end") return control;
  if (placement !== "article-body" && placement !== "article-mid") {
    return <NoteImageCta href={url} image={image} compact
      trackLabel={ctaLabel} placement={placement} className={`my-6 ${CTA_STACK_WIDTH}`} />;
  }
  const magazine = getMagazine(magazineId as MagazineId);
  if (!magazine) return control;
  return <>
    <div data-note-body-arm="study">
      <NoteStudyCard href={url} productId={magazine.id} label={brand.label}
        title={magazine.ctaCatch ?? magazine.shortTitle ?? title} description={magazine.shortDescription ?? description}
        trackLabel={ctaLabel} placement={placement} />
    </div>
    <div data-note-body-arm="text">{control}</div>
  </>;
}
