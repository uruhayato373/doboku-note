"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export interface LinksTocItem {
  id: string;
  label: string;
  shortLabel: string;
  count: number;
}

/**
 * 資格の目次。640px 未満は 1 行の横スクロールで始め、「全資格」で折り返して全件を見せる。
 * 先頭は資格をまだ考えていない人の入口「現場の実務」（Instagram の実務リールがこの名前で案内する・2026-12-27）。
 * 640px 以上は最初から全件を折り返す（トグルは出さない）。リンクはサーバーで全件描画し、JS は class を切り替えるだけ。
 */
export default function LinksToc({ items }: { items: LinksTocItem[] }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  return (
    <nav aria-label="現場の実務と資格の目次" className="mb-6 border-b border-(--rule-soft) pb-4 dark:border-(--rule-soft)">
      <button
        type="button"
        onClick={() => setExpanded(v => !v)}
        aria-expanded={expanded}
        aria-controls={listId}
        className="focus-ring mb-2 inline-flex min-h-11 items-center gap-1.5 rounded-card-inline border border-(--rule-soft) bg-(--paper) px-3 text-sm text-(--ink) transition-colors hover:bg-(--accent-fill) hover:text-(--accent) sm:hidden dark:border-(--rule-soft)"
      >
        全資格
        <ChevronDown className={cn("h-4 w-4 transition-transform", expanded && "rotate-180")} aria-hidden="true" />
      </button>
      <div
        id={listId}
        className={cn(
          "flex gap-2 sm:flex-wrap sm:overflow-visible",
          expanded ? "flex-wrap" : "-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0"
        )}
      >
        <Link href="/practice" data-cta="nav" data-cta-label="site-practice" data-cta-placement="links-hub"
          className={cn(
            "focus-ring inline-flex min-h-10 items-center whitespace-nowrap rounded-card-inline border border-(--accent) bg-(--accent-fill) px-3 text-sm font-bold text-(--accent) hover:underline dark:border-(--accent)",
            !expanded && "shrink-0 sm:shrink"
          )}>
          現場の実務
        </Link>
        {items.map((exam) => (
          <a key={exam.id} href={`#exam-${exam.id}`} title={exam.label}
            className={cn(
              "focus-ring inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-card-inline border border-(--rule-soft) bg-(--paper) px-3 text-sm text-(--ink) transition-colors hover:bg-(--accent-fill) hover:text-(--accent) dark:border-(--rule-soft)",
              !expanded && "shrink-0 sm:shrink"
            )}>
            {exam.shortLabel}{exam.count > 0 && <span className="text-xs text-(--ink-muted)">{exam.count}</span>}
          </a>
        ))}
      </div>
    </nav>
  );
}
