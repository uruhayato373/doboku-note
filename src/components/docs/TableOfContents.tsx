'use client';

import { useEffect, useMemo, useState } from 'react';
import Disclosure from '@/components/ui/Disclosure/Disclosure';
import MetaCard from '@/components/ui/MetaCard/MetaCard';
import { compactToc } from '@/lib/compact-toc.mjs';

interface TocItem {
  id: string;
  text: string;
  level: number;
}

interface TocGroup {
  heading: TocItem;
  children: TocItem[];
}

interface TableOfContentsProps {
  headings: TocItem[];
  variant?: 'sidebar' | 'mobile';
  /** 右の欄の追従ブロック（RailFollow）用。現在地の周りだけを、いつも同じ行数・1 項目 1 行で出す（行数の決め方と理由は compact-toc.mjs。欄内スクロールは使わない・design-system.md） */
  compact?: boolean;
}

/** 見出しがこの位置（画面の上端からの px）より上に来たら現在地にする */
const ACTIVE_LINE_PX = 96;
/** 追従ブロックの 1 行の高さ（1 行に切り詰めた項目 21px ＋ 間 8px） */
const COMPACT_ROW_PX = 29;

export default function TableOfContents({ headings, variant = 'sidebar', compact = false }: TableOfContentsProps) {
  const [activeId, setActiveId] = useState<string>('');

  // 現在地＝画面の上端（ACTIVE_LINE_PX）より上にある最後の見出し。目次のリンク・ページ内リンクで一気に飛んでも外れないよう、
  // 見出しが帯を横切るのを待つ（IntersectionObserver）のではなく、スクロールのたびに位置で決める（1 フレームに 1 回）
  useEffect(() => {
    if (variant === 'mobile' || headings.length === 0) return;
    const elements = headings
      .map((h) => document.getElementById(h.id))
      .filter(Boolean) as HTMLElement[];
    let frame = 0;
    const update = () => {
      frame = 0;
      const passed = elements.filter((el) => el.getBoundingClientRect().top <= ACTIVE_LINE_PX);
      setActiveId(passed.at(-1)?.id ?? '');
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, [headings, variant]);

  // Build nested groups: H2 → group, H3/H4 → children of last group
  const groups = useMemo<TocGroup[]>(() => {
    const result: TocGroup[] = [];
    for (const h of headings) {
      if (h.level === 2) {
        result.push({ heading: h, children: [] });
      } else {
        if (result.length === 0) {
          // Orphan H3/H4 before any H2: promote to top-level
          result.push({ heading: h, children: [] });
        } else {
          result[result.length - 1]!.children.push(h);
        }
      }
    }
    return result;
  }, [headings]);

  const { groups: visibleGroups, rows } = useMemo(
    () => (compact ? compactToc(groups, activeId) : { groups, rows: 0 }),
    [compact, groups, activeId],
  );

  if (headings.length === 0) return null;

  const handleClick = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      history.replaceState(null, '', `#${id}`);
    }
  };

  const tocList = (
    <ol className="ol-depth-1">
      {visibleGroups.filter(group => variant === 'sidebar' || group.heading.level === 2).map((group) => (
        <li
          key={group.heading.id}
          className={activeId === group.heading.id ? 'active' : undefined}
        >
          <a
            href={`#${group.heading.id}`}
            onClick={(e) => handleClick(e, group.heading.id)}
            className={activeId === group.heading.id ? 'active' : undefined}
            title={compact ? group.heading.text : undefined}
          >
            {group.heading.text}
          </a>
          {variant === 'sidebar' && group.children.length > 0 && (
            <ol className="ol-depth-2">
              {group.children.map((child) => (
                <li
                  key={child.id}
                  className={activeId === child.id ? 'active' : undefined}
                >
                  <a
                    href={`#${child.id}`}
                    onClick={(e) => handleClick(e, child.id)}
                    className={activeId === child.id ? 'active' : undefined}
                    title={compact ? child.text : undefined}
                  >
                    {child.text}
                  </a>
                </li>
              ))}
            </ol>
          )}
        </li>
      ))}
    </ol>
  );

  if (variant === 'mobile') {
    return (
      <>
        <MetaCard as="div" padding="compact" className="hidden zenn-desktop:block" trackNav="article-toc">
          <div className="toc-title">このページの内容</div>
          <nav aria-label="このページの目次" className="toc-content toc-content-mobile">{tocList}</nav>
        </MetaCard>
        <Disclosure
          className="zenn-desktop:hidden"
          data-cta="nav"
          data-cta-label="article-toc"
          summary={<span className="font-serif text-px-16 font-bold text-(--ink)">このページの内容</span>}
          meta={<span className="font-mono text-px-11 tabular-nums text-(--ink-muted)">{groups.filter(group => group.heading.level === 2).length}項目</span>}
        >
          <nav
            aria-label="このページの目次"
            className="toc-content toc-content-mobile max-h-[55vh] overflow-y-auto border-t border-(--rule-soft) dark:border-(--rule-soft) px-4 py-3"
          >
            {tocList}
          </nav>
        </Disclosure>
      </>
    );
  }

  if (compact) {
    return (
      <MetaCard as="div" padding="compact" trackNav="rail-follow-toc">
        <div className="toc-title">このページの現在地</div>
        <nav aria-label="このページの目次（現在地の周り）" className="toc-content toc-content-compact" style={{ minHeight: rows * COMPACT_ROW_PX }}>{tocList}</nav>
      </MetaCard>
    );
  }

  return (
    <MetaCard as="div" padding="none" className="toc-scroll p-5 pb-6">
      <div className="toc-title">目次</div>
      <nav className="toc-content">
        {tocList}
      </nav>
    </MetaCard>
  );
}
