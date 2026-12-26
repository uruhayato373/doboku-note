import { useRef } from "react";
import { TOOL_LABEL } from "@/components/tools/ToolParts";
import LinkTile from "@/components/ui/LinkTile/LinkTile";
import type { WrittenGuide } from "@/lib/quiz/written-guides";

/** 択一の結果から、記述の無料解説を選んで進む */
export default function WrittenGuideLinks({
  guides,
  onSelect,
}: {
  guides: readonly WrittenGuide[];
  onSelect: () => void;
}) {
  // 同じ結果画面で何度押しても（新しいタブで開くなど）1 回だけ数える
  const counted = useRef(false);
  if (guides.length === 0) return null;
  return (
    <section className="mt-6" aria-labelledby="written-guides">
      <h2 id="written-guides" className={`${TOOL_LABEL} mb-3`}>
        記述の解説を選ぶ（無料）
      </h2>
      {/* 共通のタイルは onClick を持たないので、包みで拾う（キーボードの Enter も click として届く） */}
      <div
        className="grid gap-3 sm:grid-cols-2"
        onClick={(e) => {
          if (counted.current || !(e.target as Element).closest("a")) return;
          counted.current = true;
          onSelect();
        }}
      >
        {guides.map((guide) => (
          <LinkTile key={guide.href} href={guide.href} title={guide.title} description={guide.description} />
        ))}
      </div>
    </section>
  );
}
