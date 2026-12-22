"use client";

import { useRef, useState } from "react";
import Button from "@/components/ui/Button/Button";
import LinkTile from "@/components/ui/LinkTile/LinkTile";
import * as gtag from "@/lib/gtag";
import {
  EMPTY_TREATMENT,
  TREATMENT_CONDITIONS,
  TREATMENT_READS,
  UNKNOWN,
  compareTreatment,
  type Side,
  type TreatmentInput,
  type TreatmentKey,
} from "@/lib/treatment-compare";

const SIDES: ReadonlyArray<{ side: Side; label: string }> = [
  { side: "current", label: "いまの会社" },
  { side: "candidate", label: "候補の会社" },
];

/**
 * 現職と候補先の待遇を並べる（登録の前に使う）。選んだ条件は画面の中だけで持ち、保存も送信もしない。
 * 判定は src/lib/treatment-compare.ts の純関数。ここには分岐を書かない。広告はここに置かない（診断の結果の後だけ）。
 */
export default function TreatmentCompare() {
  const [input, setInput] = useState<TreatmentInput>(EMPTY_TREATMENT);
  const [shown, setShown] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const result = compareTreatment(input);

  const choose = (key: TreatmentKey, side: Side, value: string) =>
    setInput((prev) => ({ ...prev, [key]: { ...prev[key], [side]: value } }));

  const run = () => {
    setShown(true);
    gtag.event({ action: "treatment_compare_result", category: "career-tool", label: "shown", params: { cta_placement: "treatment-compare" } });
    requestAnimationFrame(() => resultRef.current?.focus());
  };

  const groups = [
    { title: "候補の会社のほうが良い条件", items: result.better },
    { title: "候補の会社のほうが悪い条件", items: result.worse },
    { title: "変わらない条件", items: result.same },
    { title: "いまの会社で確かめること", items: result.ask.current },
    { title: "候補の会社に聞くこと", items: result.ask.candidate },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="mx-auto mt-10 w-full max-w-[760px] px-4 sm:px-0">
      <section aria-labelledby="treatment-compare" className="card-surface-section p-5 sm:p-6 print:hidden">
        <h2 id="treatment-compare" className="text-lg font-bold text-(--ink)">
          いまの会社と候補の会社を並べる
        </h2>
        <p className="mt-1 text-px-13 text-(--ink-muted)">
          求人票だけでは決めにくい4つの条件を比べます。分からない欄はそのままで使えます。選んだ条件は保存も送信もしません。
        </p>
        {TREATMENT_CONDITIONS.map((c) => (
          <fieldset key={c.key} className="mt-6">
            <legend className="text-px-15 font-bold text-(--ink)">{c.label}</legend>
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {SIDES.map(({ side, label }) => (
                <label key={side} className="text-px-13 text-(--ink-body)">
                  {label}
                  <select
                    value={input[c.key][side]}
                    onChange={(e) => choose(c.key, side, e.target.value)}
                    className="focus-ring mt-1 block min-h-11 w-full rounded-card-inline border border-(--rule-soft) bg-(--paper) px-2 text-base text-(--ink) dark:border-(--rule-soft)"
                  >
                    <option value={UNKNOWN}>わからない</option>
                    {c.options.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <Button onClick={run} size="md" className="mt-8 w-full sm:w-auto">
          比べる
        </Button>
      </section>

      <div ref={resultRef} tabIndex={-1} aria-live="polite" className="focus-ring">
        {shown && (
          <section aria-labelledby="treatment-compare-result" className="mt-8">
            <h2 id="treatment-compare-result" className="text-xl font-bold text-(--ink)">{result.headline}</h2>
            <p className="mt-2 text-px-15 leading-relaxed text-(--ink-body)">{result.advice}</p>
            {groups.map((g) => (
              <div key={g.title}>
                <h3 className="mt-6 text-px-16 font-bold text-(--ink)">{g.title}</h3>
                <ul className="mt-2 list-disc space-y-2 pl-5">
                  {g.items.map((item) => (
                    <li key={item} className="text-px-15 leading-relaxed text-(--ink-body)">{item}</li>
                  ))}
                </ul>
              </div>
            ))}
            <h3 className="mt-6 text-px-16 font-bold text-(--ink)">次に読むページ</h3>
            <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {TREATMENT_READS.map((r) => (
                <li key={r.href}>
                  <LinkTile
                    href={r.href}
                    title={r.title}
                    description={r.reason}
                    data={{ "data-cta": "career-need", "data-cta-label": r.label, "data-cta-placement": "treatment-compare" }}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
