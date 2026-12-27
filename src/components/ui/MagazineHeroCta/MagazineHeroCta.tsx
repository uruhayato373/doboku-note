import NoteStudyCard from "@/components/ui/NoteStudyCard/NoteStudyCard";
import NoteImageCta from "@/components/ui/NoteImageCta/NoteImageCta";
import { noteCtaImage } from "@/lib/note-cta-images";
import Image from "next/image";
import {
  getMagazine,
  buildMagazineUrl,
  type MagazineId,
} from "@/lib/note-magazines";
import { materialIdentity } from "@/lib/material-identity";
import { brandOf } from "@/lib/exam-brand";
import { NOTE_LINK_REL } from "@/lib/external-link-rel";
import { CTA_STACK_WIDTH } from '@/lib/cta-stack';

interface MagazineHeroCtaProps {
  /** note-magazines.ts に登録済みのマガジン ID */
  readonly id: MagazineId;
  readonly scopeNotice?: string | undefined;
  /** UTM tracking 識別子（= GA4 の data-cta-label） */
  readonly utmContent: string;
  /** GA4 の配置別集計。 */
  readonly placement?: string;
}

/**
 * MagazineHeroCta — note マガジンのヒーロー CTA バナー（縦型・画像中心）。
 *
 * 資格別ブランドイラスト（cta-bg）をブランド紺で覆い、白キーライン枠の中に
 * バッジ帯 → キャッチコピー → 説明 → マスコット「doboku-note 先生」→ 大ボタン を積む。
 * 文言・リンク・キャラのポーズは全て note-magazines.ts（SoT）から解決するため、
 * 商品ごとの出し分けは SoT の `ctaCatch` / `ctaButton` / `ctaPose` だけで完結する
 * （焼き込みバナーを作らない＝価格改定・マガジン追加時の画像生成が不要）。
 *
 * 使い分け:
 * - MagazineHeroCta: 記事中間 CTA・MDX 本文中の強 CTA（本コンポーネント）
 * - MagazineInlineCard: 同一記事に何枚も並べる列挙用の横長カード（`<MagazineCard variant="inline">`）
 * - HubCtaBanner: カテゴリ hub・記事末尾・サイドバーの「もくじ」タイル（商品単体ではない）
 *
 * 未公開 (`published: false`) または `noteUrl` 空の場合は null を返し描画しない（防御）。
 */
export default function MagazineHeroCta({
  id,
  utmContent,
  scopeNotice,
  placement = "article-body",
}: MagazineHeroCtaProps) {
  const magazine = getMagazine(id);
  if (!magazine) return null;

  const image = noteCtaImage(id, 'body');
  const brand = brandOf(id);
  const identity = materialIdentity(id);
  const catchCopy = magazine.ctaCatch ?? magazine.shortTitle ?? magazine.title;
  const sub = magazine.shortDescription ?? magazine.description;
  const button = magazine.ctaButton ?? "note で詳しく見る";
  const pose = magazine.ctaPose ?? "pointing";

  const url = buildMagazineUrl(magazine, utmContent);
  const ctaLabel = `${id}:${utmContent}`;
  const textCard = (
    <a
      href={url}
      target="_blank"
      rel={NOTE_LINK_REL}
      data-cta="note"
      data-cta-label={ctaLabel}
      data-cta-placement={placement}
      className={`focus-ring not-prose group relative my-6 block ${CTA_STACK_WIDTH} overflow-hidden rounded-card-content bg-(--hero-cta-band-ink) shadow-card-content transition-shadow hover:shadow-card-hover`}
    >
      {/* 背景: 資格別ブランドイラスト（未整備の資格はテーマ色ベタ塗りにフォールバック） */}
      {brand.ctaBg ? (
        <Image
          src={brand.ctaBg}
          alt=""
          fill
          sizes="672px"
          className="object-cover object-[center_30%]"
        />
      ) : (
        <div className="absolute inset-0" style={{ background: `var(${brand.themeVar})` }} />
      )}
      {/* ブランド紺のオーバーレイ＋白キーライン枠（背景の明暗に依らず白文字を AA に保つ） */}
      <div className="absolute inset-0" style={{ background: "var(--hero-cta-tint)" }} />
      <div className="pointer-events-none absolute inset-2.5 rounded-[6px] border-2 border-white/90" />

      <div className="relative flex flex-col items-center px-5 pb-5 pt-6 text-center sm:px-8 sm:pb-6 sm:pt-7">
        <span
          className="rounded-[4px] px-5 py-0.5 text-px-11 font-black tracking-widest sm:text-px-13"
          style={{ background: "var(--hero-cta-band)", color: "var(--hero-cta-band-ink)" }}
        >
          {magazine.badge}
        </span>
        {identity && <span className="mt-3 text-px-13 font-bold text-white">{identity.audience}</span>}
        <span className="mt-1 text-balance text-px-18 font-black leading-snug text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.35)] sm:text-px-22">
          {catchCopy}
        </span>
        <span className="mt-2.5 rounded-[3px] bg-white/95 px-4 py-1 text-px-12 font-bold text-(--hero-cta-sub-ink) sm:text-px-13">
          {sub}
        </span>
        {identity && <span className="mt-2 text-px-12 text-white">{identity.form}</span>}
        <Image
          src={`/images/character/avatar-${pose}.webp`}
          alt=""
          width={108}
          height={108}
          className="mt-4 h-[88px] w-[88px] rounded-full border-[3px] border-white shadow-card-hover sm:h-[108px] sm:w-[108px]"
        />
        <span className="hero-cta-button mt-4 flex w-full items-center justify-center gap-2 rounded-card-inline py-3 text-px-14 font-black text-white transition-colors sm:text-px-16">
          <span className="rounded-[4px] bg-white px-1.5 py-0.5 text-px-11 font-black text-(--hero-cta-button)">
            note
          </span>
          {button}
          <span aria-hidden>▶</span>
        </span>
      </div>
    </a>
  );
  const control = <>{scopeNotice && <p className="not-prose mb-2 text-sm leading-relaxed text-(--ink-body)">{scopeNotice}</p>}{textCard}</>;
  if (!image || placement === "article-end") return control;
  if (placement !== "article-body" && placement !== "article-mid") {
    return <NoteImageCta href={url} image={image} scopeNotice={scopeNotice}
      trackLabel={ctaLabel} placement={placement} className={`my-6 ${CTA_STACK_WIDTH}`} />;
  }
  return <>
    <div data-note-body-arm="study">
      {scopeNotice && <p className="not-prose mb-2 text-sm leading-relaxed text-(--ink-body)">{scopeNotice}</p>}
      <NoteStudyCard href={url} productId={magazine.id} label={brand.label}
        title={catchCopy} description={sub}
        trackLabel={ctaLabel} placement={placement} />
    </div>
    <div data-note-body-arm="text">{control}</div>
  </>;
}
