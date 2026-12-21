"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { getAllCategories } from "@/lib/categories";

interface SearchFiltersProps {
  category: string;
  onCategoryChange: (category: string) => void;
  onReset: () => void;
  hasQuery: boolean;
}

const CATEGORIES = getAllCategories().filter(c => c.visible !== false).map(c => ({ value: c.slug, label: c.label }));

const chipClass = (active: boolean) => cn(
  "min-h-11 shrink-0 whitespace-nowrap px-3 py-2 text-sm rounded-full border transition-colors",
  "focus-ring",
  active
    ? "bg-(--accent) text-white dark:text-(--bg) border-(--accent)"
    : "bg-(--paper) text-(--ink-body) border-(--rule-soft) hover:bg-(--accent-fill) hover:text-(--accent)"
);

/**
 * 資格の絞り込み。
 * - 検索語なし: 1 行に畳む（開閉ボタンに選択中の資格を出し、選択中は「資格のみ解除」を常に見せる）。
 *   ゼロステートが資格の一覧を持つため、初期画面を資格の選択肢で埋めない。
 * - 検索語あり: 1 行の横スクロールのチップ（最初の結果を押し下げない）。
 */
export function SearchFilters({
  category,
  onCategoryChange,
  onReset,
  hasQuery,
}: SearchFiltersProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const selectedLabel = CATEGORIES.find(c => c.value === category)?.label;

  const chips = (
    <>
      <button type="button" onClick={() => onCategoryChange("")} aria-pressed={!category} className={chipClass(!category)}>
        すべて
      </button>
      {CATEGORIES.map((cat) => (
        <button
          type="button"
          key={cat.value}
          onClick={() => onCategoryChange(cat.value)}
          aria-pressed={category === cat.value}
          className={chipClass(category === cat.value)}
        >
          {cat.label}
        </button>
      ))}
    </>
  );

  const clearButtons = (
    <>
      {category && <button type="button" onClick={() => onCategoryChange("")} className="focus-ring min-h-11 shrink-0 whitespace-nowrap px-3 py-2 text-sm text-(--accent) underline">資格のみ解除</button>}
      {(category || hasQuery) && (
        <button
          type="button"
          onClick={onReset}
          className="focus-ring min-h-11 shrink-0 whitespace-nowrap rounded-card-inline px-3 py-2 text-sm text-(--ink-muted) hover:text-(--ink) transition-colors"
        >
          検索をリセット
        </button>
      )}
    </>
  );

  if (hasQuery) {
    return (
      <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="資格で絞る">
        {chips}
        {clearButtons}
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(v => !v)}
          aria-expanded={open}
          aria-controls={panelId}
          className="focus-ring inline-flex min-h-11 items-center gap-2 rounded-full border border-(--rule-soft) bg-(--paper) px-3 py-2 text-sm text-(--ink-body) transition-colors hover:bg-(--accent-fill) hover:text-(--accent)"
        >
          <span>資格で絞る</span>
          <span className="text-(--accent)">{selectedLabel ?? "すべて"}</span>
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
        </button>
        {clearButtons}
      </div>
      <div id={panelId} hidden={!open} role="group" aria-label="資格で絞る" className="mt-2 flex flex-wrap items-center gap-2">
        {chips}
      </div>
    </div>
  );
}
