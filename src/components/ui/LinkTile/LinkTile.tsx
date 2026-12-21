import type { ReactNode } from 'react';
import Link from 'next/link';
import NavChevron from '@/components/ui/NavChevron/NavChevron';

/**
 * 枠つきのタイル（題名＋ひとこと）＝行き先のカードの A。行き先に画像が無い所（テーマ・法令・ツール・基準書の章や節・資格の橋渡し・前後の文字だけのカード・トップの領域）の
 * 少数の入口が使う。項目が多く読み比べる一覧は LinkRow（B）、行き先が記事なら画像つきの ArticleCard か ArticleThumbRow を使う（2026-11-17 運営者判断）。
 * 見た目は globals.css の .nav-tile（角 12px・弱い影・ホバーで枠と面を軽く強調）と右端の共通シェブロン（外部は右上の矢印・前へは左）。
 * 並べ方（grid の列数）は呼び出し側が決める。計測の data-cta-label などは data で渡す。2026-12-21 に表示監査の A へそろえた。
 */
type LinkTileProps = {
  readonly href: string;
  readonly title: ReactNode;
  /** 題名の下のひとこと（2 行まで） */
  readonly description?: ReactNode | undefined;
  /** 題名の上の小さな行（英字のラベル・「前の章」など） */
  readonly eyebrow?: ReactNode | undefined;
  /** 左の目印（アイコン）。淡い面の角丸の枠に入れる */
  readonly icon?: ReactNode | undefined;
  /** ひとことの下の行（件数・日付・行き先の名前など） */
  readonly meta?: ReactNode | undefined;
  /** md: 記事末・ツールの短い一覧／lg: 一覧ページの入口（余白と題名が大きい） */
  readonly size?: 'md' | 'lg';
  /** 題名を明朝にする（一覧ページの入口） */
  readonly serif?: boolean;
  readonly align?: 'left' | 'right';
  /** 方向の印。next: 右シェブロン（既定）／prev: 左シェブロン（前へ）／none: 出さない */
  readonly direction?: 'next' | 'prev' | 'none';
  /** 今いるページ（モバイルのカテゴリナビ） */
  readonly current?: boolean;
  /** 上端の色の帯（資格トップのカード）。CSS の色の値 */
  readonly accentBar?: string | undefined;
  /** 題名の段（一覧ページの見出しの並びに合わせる） */
  readonly headingLevel?: 'h2' | 'h3' | 'h4';
  readonly className?: string;
  /** 計測の属性（data-cta-label など）。そのままリンクへ付ける */
  readonly data?: Readonly<Record<`data-${string}`, string>>;
  readonly children?: ReactNode;
};

const SIZE = {
  md: { pad: 'px-4 py-3', title: 'text-px-15 font-medium', icon: 'h-9 w-9 rounded-[9px]' },
  lg: { pad: 'px-4 py-4 sm:px-5 sm:py-5', title: 'text-px-16 font-bold sm:text-lg', icon: 'h-10 w-10 rounded-[10px] sm:h-12 sm:w-12 sm:rounded-card-nav' },
} as const;

export default function LinkTile({
  href, title, description, eyebrow, icon, meta, size = 'md', serif = false, align = 'left', direction = 'next', current = false, accentBar, headingLevel, className = '', data, children,
}: LinkTileProps) {
  const s = SIZE[size];
  const Title = headingLevel ?? 'span';
  const external = /^https?:\/\//.test(href);
  const showChevron = direction !== 'none' && !current;
  const frame = current ? 'border-(--accent) bg-(--accent-fill) dark:border-(--accent)' : 'dark:border-(--rule-soft)';
  const body = (
    <>
      {accentBar && <span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: accentBar }} />}
      {icon && <span aria-hidden className={`flex shrink-0 items-center justify-center bg-(--accent-fill) text-(--accent) ${s.icon}`}>{icon}</span>}
      <span className={`block min-w-0 flex-1${align === 'right' ? ' text-right' : ''}`}>
        {eyebrow && <span className="mb-1 block text-xs text-(--ink-muted)">{eyebrow}</span>}
        <Title className={`block ${s.title} leading-snug text-(--ink)${serif ? ' font-serif' : ''}`}>{title}</Title>
        {description && <span className="mt-1 line-clamp-2 block text-px-13 leading-relaxed text-(--ink-muted)">{description}</span>}
        {meta && <span className="mt-2 block text-xs text-(--ink-muted)">{meta}</span>}
        {children}
      </span>
      {showChevron && <NavChevron kind={external ? 'external' : direction} />}
    </>
  );
  const cls = `nav-tile nav-chevron-host focus-ring h-full min-h-11 overflow-hidden ${s.pad} ${frame} ${className}`;
  // 外部の行き先（ツールから公式の様式など）は a で開く
  if (external) {
    return <a href={href} target="_blank" rel="noopener noreferrer" {...data} className={cls}>{body}</a>;
  }
  return <Link href={href} aria-current={current ? 'page' : undefined} {...data} className={cls}>{body}</Link>;
}
