import Link from "next/link";
import Button from "@/components/ui/Button/Button";
import Disclosure from "@/components/ui/Disclosure/Disclosure";
import { TOOL_LABEL } from "@/components/tools/ToolParts";
import { questionRef } from "@/lib/quiz/refs";
import { reviewList, type ReviewEntry, type ReviewItem } from "@/lib/quiz/review";

const CONFIDENCE = { sure: "自信あり", unsure: "自信なし" } as const;
const SHOWN = 100;

function dueText({ state, due }: ReviewItem): string {
  if (state.kind === "overdue") return `${state.days}日超過（${due}）`;
  if (state.kind === "today") return "今日が期日";
  if (state.kind === "upcoming") return `${due}（あと${state.days}日）`;
  return "日付なし";
}

/** 印を付けた問題と間違えた問題の一覧。期日が来たものをまとめて解ける */
export default function ReviewList({
  exam,
  entries,
  wrongIds,
  today,
  disabled,
  onStart,
}: {
  exam: string;
  entries: readonly ReviewEntry[];
  wrongIds: ReadonlySet<string>;
  today: string;
  disabled: boolean;
  onStart: (ids: string[]) => void;
}) {
  const items = reviewList(entries, wrongIds, today);
  if (items.length === 0) return null;
  const due = items.filter((i) => i.state.kind === "overdue" || i.state.kind === "today");
  const overdue = due.filter((i) => i.state.kind === "overdue").length;
  const unsure = items.filter((i) => i.confidence === "unsure");
  return (
    <section className="mb-8" aria-labelledby="review-list">
      <h2 id="review-list" className={`${TOOL_LABEL} mb-3`}>復習リスト</h2>
      <p className="text-sm text-(--ink-body)">
        全{items.length}問・今日までの期日 {due.length}問（うち超過 {overdue}問）・自信なし {unsure.length}問
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="soft" disabled={disabled || due.length === 0} onClick={() => onStart(due.map((i) => i.id))}>
          期日の問題を解く（{due.length}）
        </Button>
        {unsure.length > 0 && (
          <Button variant="secondary" disabled={disabled} onClick={() => onStart(unsure.map((i) => i.id))}>
            自信なしを解く（{unsure.length}）
          </Button>
        )}
      </div>
      <Disclosure summary="一覧を見る" summaryClassName="text-sm font-semibold text-(--ink)" className="mt-3">
        <ul className="divide-y divide-(--rule-soft) px-4 pb-3">
          {items.slice(0, SHOWN).map((item) => {
            const ref = questionRef(exam, item.id);
            return (
              <li key={item.id} className="py-2 text-sm text-(--ink-body)">
                {ref ? (
                  <Link href={ref.path} prefetch={false} className="focus-ring font-bold text-(--accent) hover:underline">{ref.label}</Link>
                ) : (
                  <span className="font-bold">番号を読めない問題</span>
                )}
                <span className="block text-px-12 text-(--ink-muted)">
                  {item.confidence ? CONFIDENCE[item.confidence] : "自信度は不明"}・{dueText(item)}
                </span>
              </li>
            );
          })}
        </ul>
        {items.length > SHOWN && <p className="px-4 pb-3 text-px-12 text-(--ink-muted)">ほか {items.length - SHOWN}問</p>}
      </Disclosure>
    </section>
  );
}
