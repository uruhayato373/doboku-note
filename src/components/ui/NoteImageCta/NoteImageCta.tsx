import Image from 'next/image';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';

interface NoteImageCtaProps {
  href: string;
  image: {
    src: string; width: number; height: number; alt: string;
    caption?: { title: string; description: string };
  };
  trackLabel: string;
  placement: string;
  scopeNotice?: string | undefined;
  compact?: boolean;
  showDescription?: boolean;
  actionLabel?: string | undefined;
  className?: string;
}

type NoteCtaLinkProps = Pick<NoteImageCtaProps, 'href' | 'trackLabel' | 'placement'> & {
  className: string;
  children: React.ReactNode;
};

/** 画像カードと教材カードの枠・外部リンク属性・計測を一か所で管理する。 */
export function NoteCtaLink({ href, trackLabel, placement, className, children }: NoteCtaLinkProps) {
  return <a href={href} target="_blank" rel={NOTE_LINK_REL}
    data-cta="note" data-cta-label={trackLabel} data-cta-placement={placement}
    className={`focus-ring not-prose rounded-card-content border border-(--rule-soft) dark:border-(--rule) shadow-card-content transition-shadow hover:shadow-card-hover ${className}`}>
    {children}
  </a>;
}

/**
 * 完成画像を表示し、指定された面だけ商品名・収録内容を添える。
 *
 * 既定は小さめ表示（左に小さな表紙・右に商品名とボタン）。全幅の画像（752×376 など）は最初の画面の 4 割を占め、
 * 本文の書き出しを押し下げていた（2026-11-15 運営者指示でサイト全体を小さめに統一）。右の欄（placement に sidebar /
 * docs-sb を含む・幅 300px）は横に並べると窮屈なので画像のまま。
 */
export default function NoteImageCta({ href, image, trackLabel, placement, compact: compactProp, showDescription = false, actionLabel, scopeNotice, className = '' }: NoteImageCtaProps) {
  const compact = compactProp ?? !/sidebar|docs-sb/.test(placement);
  return <>
    {scopeNotice && <p className="not-prose mb-2 text-sm leading-relaxed text-(--ink-body)">{scopeNotice}</p>}
    <NoteCtaLink href={href} trackLabel={trackLabel} placement={placement}
      className={`note-image-cta ${compact ? 'flex flex-wrap items-start bg-(--paper)' : 'block'} overflow-hidden ${className}`}>
    <Image src={image.src} alt={showDescription && image.caption ? '' : image.alt} width={image.width} height={image.height}
      unoptimized className={compact ? 'block h-auto w-28 shrink-0 sm:w-44' : 'block h-auto w-full'} />
    {(compact || showDescription) && image.caption && <span className="block min-w-0 flex-[1_1_8rem] bg-(--paper) px-4 py-3 text-(--ink)">
      <span className="block text-sm font-bold leading-relaxed">{image.caption.title}</span>
      {showDescription && <span className="mt-2 block text-sm leading-relaxed text-(--ink-body)">{image.caption.description}</span>}
      {actionLabel && <span className="mt-2 block text-px-13 font-bold text-(--accent)">{actionLabel}</span>}
    </span>}
  </NoteCtaLink></>;
}
