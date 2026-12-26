import { useState } from "react";
import Button from "@/components/ui/Button/Button";
import { TOOL_INPUT, TOOL_LABEL, ToolPanel } from "@/components/tools/ToolParts";
import { fieldKeyOfId, fieldsOf } from "@/lib/quiz/fields";
import { QUICK_COUNT, type QuickSession } from "@/lib/quiz/select";

const ROUNDS = Array.from({ length: 20 }, (_, i) => i + 1);

/** 分野を選んで最大 3 問。前回の間違い・中断した続きからも始められる */
export default function QuickStart({
  exam,
  specialtySubjects,
  specialty,
  wrongIds,
  session,
  disabled,
  notice,
  onStart,
  onResume,
}: {
  exam: string;
  specialtySubjects: readonly string[];
  specialty: string | null;
  wrongIds: ReadonlySet<string>;
  session: QuickSession | null;
  disabled: boolean;
  notice: string;
  onStart: (source: "new" | "wrong", field: string | null, round: number) => void;
  onResume: () => void;
}) {
  const [picked, setPicked] = useState("");
  const [round, setRound] = useState(1);
  const fields = fieldsOf(exam).filter((f) => !specialtySubjects.includes(f.key) || f.key === specialty);
  // 部門を替えて選べなくなった分野は「すべて」に戻す
  const field = fields.some((f) => f.key === picked) ? picked : "";
  const hasWrong = [...wrongIds].some((id) => {
    const key = fieldKeyOfId(exam, id);
    if (field) return key === field;
    return !key || !specialtySubjects.includes(key) || key === specialty;
  });
  const rest = session ? session.ids.filter((id) => !(id in session.answers)).length : 0;

  return (
    <section className="mb-8" aria-labelledby="quick-start">
      <ToolPanel>
      <h2 id="quick-start" className="font-bold text-(--ink) text-px-18">まず{QUICK_COUNT}問だけ</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_9rem]">
        <label className="block">
          <span className={`${TOOL_LABEL} mb-1 block`}>分野</span>
          <select className={TOOL_INPUT} value={field} onChange={(e) => setPicked(e.target.value)}>
            <option value="">すべて</option>
            {fields.map((f) => (
              <option key={f.key} value={f.key}>{f.label}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={`${TOOL_LABEL} mb-1 block`}>問題の組</span>
          <select className={TOOL_INPUT} value={round} onChange={(e) => setRound(Number(e.target.value))}>
            {ROUNDS.map((n) => (
              <option key={n} value={n}>{n}組目</option>
            ))}
          </select>
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="md" disabled={disabled} onClick={() => onStart("new", field || null, round)}>
          {QUICK_COUNT}問始める
        </Button>
        {hasWrong && (
          <Button variant="soft" size="md" disabled={disabled} onClick={() => onStart("wrong", field || null, round)}>
            前回まちがえた問題から
          </Button>
        )}
        {session && (
          <Button variant="secondary" size="md" disabled={disabled} onClick={onResume}>
            {rest > 0 ? `中断した続きから（残り${rest}問）` : "解き終えた組の結果を見る"}
          </Button>
        )}
      </div>
      {notice && <p role="status" className="mt-3 text-sm text-(--ink-body)">{notice}</p>}
      </ToolPanel>
    </section>
  );
}
