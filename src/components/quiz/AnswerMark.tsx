import { TOOL_LABEL } from "@/components/tools/ToolParts";
import ChoiceButton from "@/components/quiz/ChoiceButton";
import { addDays, REVIEW_OFFSETS, type ReviewEntry } from "@/lib/quiz/review";

/** 解答後に任意で付ける、自信度と次に解く日 */
export default function AnswerMark({
  entry,
  today,
  onMark,
}: {
  entry: ReviewEntry | undefined;
  today: string;
  onMark: (patch: Partial<Pick<ReviewEntry, "confidence" | "due">>) => void;
}) {
  const confidence = entry?.confidence ?? null;
  const due = entry?.due ?? null;
  return (
    <div className="mt-4 rounded-card-content border border-(--rule-soft) p-4 dark:border-(--rule-soft)">
      <p className="mb-3 text-px-12 text-(--ink-muted)">任意です。もう一度押すと外せます。</p>
      <div role="group" aria-label="自信" className="flex flex-wrap items-center gap-2">
        <span className={`${TOOL_LABEL} w-20`}>自信</span>
        {(["sure", "unsure"] as const).map((value) => (
          <ChoiceButton key={value} active={confidence === value} onClick={() => onMark({ confidence: confidence === value ? null : value })}>
            {value === "sure" ? "あり" : "なし"}
          </ChoiceButton>
        ))}
      </div>
      <div role="group" aria-label="次に解く日" className="mt-3 flex flex-wrap items-center gap-2">
        <span className={`${TOOL_LABEL} w-20`}>次に解く日</span>
        {REVIEW_OFFSETS.map(({ days, label }) => {
          const day = addDays(today, days);
          return (
            <ChoiceButton key={days} active={due === day} onClick={() => onMark({ due: due === day ? null : day })}>
              {label}
            </ChoiceButton>
          );
        })}
      </div>
      {due && <p role="status" className="mt-2 text-px-12 text-(--ink-muted)">{due} に復習リストの期日になります。</p>}
    </div>
  );
}
