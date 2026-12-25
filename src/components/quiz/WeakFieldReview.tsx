import { TOOL_LABEL } from "@/components/tools/ToolParts";
import { countByField } from "@/lib/quiz/fields";

/** 間違えた問題を分野ごとに数え、分野を選んで解き直す（端末内の記録だけを使う） */
export default function WeakFieldReview({
  exam,
  wrongIds,
  disabled,
  onSelect,
}: {
  exam: string;
  wrongIds: ReadonlySet<string>;
  disabled: boolean;
  onSelect: (field: string) => void;
}) {
  const fields = countByField(exam, wrongIds);
  if (fields.length === 0) return null;
  return (
    <section className="mb-8" aria-labelledby="weak-fields">
      <h2 id="weak-fields" className={`${TOOL_LABEL} mb-3`}>
        分野を選んで復習
      </h2>
      <div className="grid gap-2.5 grid-cols-2 sm:grid-cols-3">
        {fields.map((field) => (
          <button
            key={field.key}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(field.key)}
            className="focus-ring card-surface-content p-3 text-left shadow-none transition-colors hover:border-(--accent) disabled:opacity-60"
          >
            <span className="block font-bold text-(--ink) text-px-14">{field.label}</span>
            <span className="mt-0.5 block text-px-12 text-(--ink-muted)">間違い {field.count}問</span>
          </button>
        ))}
      </div>
    </section>
  );
}
