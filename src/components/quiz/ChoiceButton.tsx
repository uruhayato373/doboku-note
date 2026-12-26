import type { ReactNode } from "react";

/** 押すと選ばれた状態が残るボタン（aria-pressed） */
export default function ChoiceButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`focus-ring min-h-11 rounded-card-content border px-3 py-2 text-sm font-bold transition-colors ${active ? "border-(--accent) bg-(--accent-fill) text-(--accent) dark:border-(--accent)" : "border-(--rule-soft) text-(--ink-body) hover:border-(--accent) dark:border-(--rule-soft)"}`}
    >
      {children}
    </button>
  );
}
