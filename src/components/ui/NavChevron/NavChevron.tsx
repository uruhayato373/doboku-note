import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * 行き先を選ぶカード（入口のタイル A・区切り線の一覧 B・前後の移動）の右端の印（読み上げない）。
 * 内部の遷移は右シェブロン、前へは左シェブロン、外部の遷移は右上の矢印。ホバー・フォーカスでの少しの移動は globals.css の .nav-chevron。
 * 本文の中の「次へ →」のような文字のリンクは従来どおり Arrow を使い、カードに両方を重ねない。
 */
export default function NavChevron({ kind = 'next', className = '' }: { readonly kind?: 'next' | 'prev' | 'external'; readonly className?: string }) {
  const Icon = kind === 'prev' ? ChevronLeft : kind === 'external' ? ArrowUpRight : ChevronRight;
  return <Icon aria-hidden="true" focusable="false" className={`nav-chevron nav-chevron-${kind === 'prev' ? 'prev' : 'next'} h-[18px] w-[18px] ${kind === 'prev' ? 'order-first ml-0 mr-0' : ''} ${className}`} strokeWidth={2} />;
}
