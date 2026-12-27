import type { ReactNode } from 'react';
import Link from 'next/link';
import ContentThumbnail from '@/components/ui/ContentThumbnail';
import RankMarker from '@/components/ui/RankMarker/RankMarker';
import NavChevron from '@/components/ui/NavChevron/NavChevron';
import { bandSupplement } from '@/lib/thumbnail-band';
import ThumbTile from '@/components/ui/ThumbTile';
import { thumbKind, tileFor } from '@/lib/thumb-frame';
import type { CardImage } from '@/lib/site-thumbnail';

type Variant = 'card' | 'rail' | 'feed';

interface ArticleThumbRowProps {
  readonly href: string;
  readonly title: string;
  /** タイトルの下に添える補足（出典・ヒント・抜粋） */
  readonly caption?: ReactNode;
  /** 無ければサムネイルを出さない（検索結果の記事でないページ・トップの新着の画像の無い記事） */
  readonly image?: CardImage | undefined;
  /** リンク側の計測ラベル（面の data-cta-label より優先される） */
  readonly ctaLabel?: string;
  /**
   * 見た目の型（2026-11-16 にサムネイルの行の 3 実装をここへまとめた）。
   * card: 枠つき・96px（記事末の次のステップ・この記事のテーマ）。rail: 枠なし・96px（右の欄の回遊）。
   * feed: 区切り線の一覧の行・124/168px・明朝の題名と抜粋・順位（資格トップの一覧・よく読まれている記事）。一覧に混ぜるインフィード広告はこの型に合わせる。
   */
  readonly variant?: Variant;
  /** feed だけ: 順位の数字 */
  readonly rank?: number;
  /** feed だけ: 最初の画面の画像を先に読む */
  readonly eager?: boolean;
  /** feed だけ: 題名の見出しの段 */
  readonly headingLevel?: 'h3' | 'h4';
  /** feed だけ: 題名の上の小さな行（資格名・記事の種類） */
  readonly eyebrow?: ReactNode | undefined;
  /** feed だけ: 抜粋の下の行（バッジ・日付・タグ） */
  readonly meta?: ReactNode | undefined;
  /** feed だけ: 区切り線の一覧の行ではなく、1 件ずつ枠で囲んだカード（トップの新着・検索結果）。li は呼び出し側 */
  readonly framed?: boolean;
  /** feed だけ: サムネイルの幅の型（compact: 124/168px・wide: 128/188/204px） */
  readonly thumb?: 'compact' | 'wide';
  /** feed だけ: 写真の下帯を出すか（既定は出す。トップの新着は題名と重なるので省く・DN-1514）。小型の card・rail は常に省く */
  readonly band?: boolean;
  /** feed・framed だけ: 右端に共通のシェブロンを出す（トップの新着） */
  readonly chevron?: boolean;
  /** 計測の属性（data-cta-label 以外）。そのままリンクへ付ける */
  readonly data?: Readonly<Record<`data-${string}`, string>>;
}


/**
 * 小型サムネイルつきの 1 行リンク（左に OGP 比のサムネイル・右にタイトル）。リンクの data-thumb で写真と OGP の表示・クリックを分けて計測する。
 * サムネイルの縦横比は self-start で保つ（親 flex の align-items:stretch がサムネを文字の列の高さに引き伸ばす・2026-07-15）。
 */
export default function ArticleThumbRow({ href, title, caption, image, ctaLabel, variant = 'card', rank, eager = false, headingLevel: Heading = 'h3', eyebrow, meta, framed = false, thumb: thumbSize = 'compact', band = true, chevron = false, data }: ArticleThumbRowProps) {
  const tile = image && tileFor(image, variant === 'feed' ? 'list' : 'small');
  const label = { ...data, ...(image ? { 'data-thumb': thumbKind(image, tile) } : {}), ...(ctaLabel ? { 'data-cta-label': ctaLabel } : {}) };
  if (variant === 'feed') {
    const width = thumbSize === 'wide' ? 'w-[128px] sm:w-[188px] md:w-[204px]' : 'w-[124px] sm:w-[168px]';
    // 260px 以下（400% 拡大など）は画像を上に積む。横に並べると題名と日付の幅が足りず横にはみ出す
    // sizes は CSS の実幅と同じ境界（sm＝640px・md＝768px ちょうどを含む min-width を大きい順に）
    const sizes = thumbSize === 'wide' ? '(min-width: 768px) 204px, (min-width: 640px) 188px, 128px' : '(min-width: 640px) 168px, 124px';
    const row = (
        <Link href={href} {...label} className={framed
          ? `focus-ring nav-tile nav-chevron-host group gap-3 p-3 max-[260px]:flex-wrap sm:gap-4 sm:p-4 ${chevron ? 'items-center' : 'items-start'}`
          : 'focus-ring group flex gap-3 py-4 max-[260px]:flex-wrap sm:gap-4'}>
          {image && <div data-thumb-frame="" className={`relative aspect-1200/630 ${width} shrink-0 max-[260px]:w-full self-start overflow-hidden ${framed ? 'rounded-[8px]' : 'border border-(--rule-soft)'} bg-(--bg)`}>
            {tile ? <ThumbTile tile={tile} /> : <ContentThumbnail src={image.src} fallback={image.fallback} band={band ? image.band : null} eager={eager} sizes={sizes} />}
          </div>}
          <div className="flex min-w-0 flex-1 gap-2.5">
            {rank != null && <RankMarker rank={rank} />}
            <div className="flex min-w-0 flex-col gap-1">
              {eyebrow && <p className="text-xs text-(--ink-muted)">{eyebrow}</p>}
              <Heading className="font-serif text-px-15 font-bold leading-snug text-(--ink) transition-colors group-hover:text-(--accent) sm:text-lg sm:leading-7">
                {title}
              </Heading>
              {caption && <p className="line-clamp-2 text-px-13 text-(--ink-muted) sm:text-sm">{caption}</p>}
              {meta}
            </div>
          </div>
          {framed && chevron && <NavChevron />}
        </Link>
    );
    return framed ? row : <li className="border-b border-(--rule-soft) last:border-b-0">{row}</li>;
  }
  // 96px の小型枠は帯を描かない（DN-1514・帯の末尾が切れていた）。帯にしか無い識別の語は題名の隣に補う
  const thumbnail = image && (
    <span data-thumb-frame="" className="block aspect-1200/630 w-24 shrink-0 self-start overflow-hidden rounded-card-inline bg-(--bg)">
      {tile ? <ThumbTile tile={tile} /> : <ContentThumbnail src={image.src} fallback={image.fallback} band={image.band} frame="small" sizes="96px" />}
    </span>
  );
  const extra = bandSupplement(title, image?.band);
  const titleText = extra ? <>{title}<span className="ml-1 font-normal text-(--ink-muted)">（{extra}）</span></> : title;
  if (variant === 'rail') {
    return (
      <Link href={href} {...label} className="focus-ring flex min-h-11 items-start gap-3 text-sm text-brand hover:underline">
        {rank != null && <RankMarker rank={rank} />}
        {thumbnail}
        <span className="line-clamp-2 min-w-0 font-semibold">{titleText}</span>
      </Link>
    );
  }
  return (
    <Link
      href={href}
      {...label}
      className="card-interactive card-surface-content focus-ring not-prose group flex min-h-11 items-start gap-3 p-2 hover:border-brand dark:hover:border-brand"
    >
      {thumbnail}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-semibold text-brand group-hover:underline">{titleText}</span>
        {/* line-clamp は display:-webkit-box を使う。block を足すと打ち消され 2 行で切れない（2026-11-26） */}
        {caption && <span className="mt-0.5 line-clamp-2 text-xs text-(--ink-muted)">{caption}</span>}
      </span>
    </Link>
  );
}
