import Link from 'next/link';
import NavChevron from '@/components/ui/NavChevron/NavChevron';
import { Fragment } from 'react';
import { getCategoryJumps } from '@/lib/category-jumps';
import { phraseSegments } from '@/lib/phrase-break';

export default function CategoryJumpNav({ category }: { category: string }) {
  const items = getCategoryJumps(category);
  if (items.length === 0) return null;

  const layoutClass = items.length <= 3
    ? 'grid grid-cols-3'
    : 'grid grid-cols-2 sm:grid-cols-3';

  return (
    <nav
      aria-label="この資格の学習メニュー"
      data-cta="nav"
      data-cta-label="category-jump-nav"
      className="border-b border-(--rule-soft) py-4"
    >
      <div className="mb-3">
        <div className="text-px-17 font-bold tracking-[0.02em] text-(--ink)">
          学習を始める
        </div>
      </div>
      <ul className={`${layoutClass} gap-2`}>
        {items.map((item) => (
          <li
            key={item.href}
            className="min-w-0"
          >
            {/* 少数の入口は A の共通枠（2026-12-21）。3 列の狭い枠（375px で約 95px）でも「受験ガイド」を語の途中で折らないよう、
                矢印は右上に置いて名前に幅を譲り、語の切れ目でだけ折り返す（phraseSegments ＋ keep-all） */}
            <Link
              href={item.href}
              className="nav-tile nav-chevron-host focus-ring h-full min-h-11 items-center px-3 py-3 pr-7 text-px-13 font-bold text-(--ink) [word-break:keep-all] sm:text-sm"
            >
              <span className="min-w-0">{phraseSegments(item.label).map((part, i) => <Fragment key={i}>{i > 0 && <wbr />}{part}</Fragment>)}</span><NavChevron className="absolute right-2 top-2.5 h-4 w-4" />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
