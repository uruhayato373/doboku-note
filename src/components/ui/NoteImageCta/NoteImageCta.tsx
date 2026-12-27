import Image from 'next/image';
import { NOTE_LINK_REL } from '@/lib/external-link-rel';

interface NoteImageCtaProps {
  href: string;
  image: {
    src: string; width: number; height: number; alt: string;
    /** audience=資格・級・部門、form=教材の形（src/lib/material-identity.ts） */
    caption?: { audience?: string; title: string; form?: string; description: string };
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

/** 教材カードの文字。表紙を見なくても「何の資格の・何の教材か」と、note へ移ることが読める */
function MaterialText({ audience, title, form, description, action = 'note で内容を見る' }: {
  audience?: string | undefined; title: string; form?: string | undefined; description?: string | undefined; action?: string | undefined;
}) {
  return <>
    {audience && <span className="block text-xs font-bold leading-snug text-(--ink-body)">{audience}</span>}
    <span className="mt-0.5 block text-sm font-bold leading-snug text-(--ink)">{title}</span>
    {form && <span className="mt-1 block text-xs leading-snug text-(--ink-body)">{form}</span>}
    {description && <span className="mt-1.5 block text-px-13 leading-relaxed text-(--ink-body)">{description}</span>}
    <span className="mt-1.5 block text-px-13 font-bold text-(--accent)">{action}<span aria-hidden="true"> →</span></span>
  </>;
}

/**
 * 完成画像と、対象の資格・部門 → 主題 → 教材の形の順の文字を出す。
 *
 * 既定は小さめ表示（左に小さな表紙・右に文字）。全幅の画像（752×376 など）は最初の画面の 4 割を占め、
 * 本文の書き出しを押し下げていた（2026-11-15 運営者指示でサイト全体を小さめに統一）。右の欄（placement に sidebar /
 * docs-sb を含む・幅 300px）は横に並べると窮屈なので、画像の下に文字を置く。
 */
export default function NoteImageCta({ href, image, trackLabel, placement, compact: compactProp, showDescription = false, actionLabel, scopeNotice, className = '' }: NoteImageCtaProps) {
  const compact = compactProp ?? !/sidebar|docs-sb/.test(placement);
  const { caption } = image;
  return <>
    {scopeNotice && <p className="not-prose mb-2 text-sm leading-relaxed text-(--ink-body)">{scopeNotice}</p>}
    <NoteCtaLink href={href} trackLabel={trackLabel} placement={placement}
      className={`note-image-cta ${compact ? 'flex items-start gap-3 p-3 sm:gap-4' : 'block'} bg-(--paper) overflow-hidden ${className}`}>
    <Image src={image.src} alt={caption ? '' : image.alt} width={image.width} height={image.height}
      unoptimized className={compact ? 'block h-auto w-28 shrink-0 rounded-card-inline sm:w-44' : 'block h-auto w-full'} />
    {caption && <span className={`block min-w-0 text-(--ink) ${compact ? 'flex-1' : 'px-3 py-2.5'}`}>
      <MaterialText {...caption} description={showDescription ? caption.description : undefined} action={actionLabel} />
    </span>}
  </NoteCtaLink></>;
}
