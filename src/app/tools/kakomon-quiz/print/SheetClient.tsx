"use client";

import { useEffect, useState } from "react";
import Button, { ButtonLink } from "@/components/ui/Button/Button";
import { TOOL_INPUT, TOOL_LABEL, ToolLayout, ToolPanel } from "@/components/tools/ToolParts";
import { SITE_ORIGIN } from "@/config/site-identity.mjs";
import { isQuizExamId, QUIZ_EXAM_LIST, quizExam } from "@/lib/quiz/exams";
import { fieldLabel, fieldsOf } from "@/lib/quiz/fields";
import { correctLabel } from "@/lib/quiz/grading";
import { questionRef } from "@/lib/quiz/refs";
import { buildSheet, parseSheetQuery, SHEET_MAX, SHEET_MAX_SET, sheetQuery, type SheetConditions } from "@/lib/quiz/sheet";
import type { QuizDataset, QuizQuestion } from "@/lib/quiz/types";

const CELL = "border border-(--rule-soft) px-2 py-1.5 align-top dark:border-(--rule-soft)";

export default function SheetClient() {
  // URL の条件は mount 後に読む（静的書き出しのため）
  const [conditions, setConditions] = useState<SheetConditions | null>(null);
  const [data, setData] = useState<QuizDataset | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [showAnswers, setShowAnswers] = useState(false);
  const [printAnswers, setPrintAnswers] = useState(true);
  const [countText, setCountText] = useState("");

  useEffect(() => {
    const initial = parseSheetQuery(window.location.search);
    setConditions(initial);
    setCountText(String(initial.count));
  }, []);

  const exam = conditions?.exam;
  useEffect(() => {
    if (!exam) return;
    let stale = false;
    setData(null);
    setError(false);
    fetch(quizExam(exam).dataUrl, { cache: "force-cache" })
      .then((res) => {
        if (!res.ok) throw new Error(String(res.status));
        return res.json() as Promise<QuizDataset>;
      })
      .then((json) => !stale && setData(json))
      .catch(() => !stale && setError(true));
    return () => {
      stale = true;
    };
  }, [exam, retry]);

  if (!conditions) return <ToolLayout><p className="text-sm text-(--ink-muted)">読み込み中…</p></ToolLayout>;

  function update(patch: Partial<SheetConditions>) {
    // 直したあとの条件を URL の読み方に通して、部門と分野の食い違いを残さない
    const next = parseSheetQuery(sheetQuery({ ...conditions!, ...patch }));
    window.history.replaceState(null, "", sheetQuery(next));
    setConditions(next);
    return next;
  }

  const current = conditions;
  const info = quizExam(current.exam);
  const sheet = data && data.exam === current.exam ? buildSheet(data.questions, current) : null;
  const byId = new Map<string, QuizQuestion>((data?.questions ?? []).map((q) => [q.id, q]));
  const rows = (sheet?.ids ?? []).flatMap((id) => {
    const q = byId.get(id);
    const ref = questionRef(current.exam, id);
    return q && ref ? [{ q, ref }] : [];
  });
  const summary = [
    info.label,
    info.specialties.find((s) => s.subject === current.specialty)?.label,
    current.year ? data?.years.find((y) => y.year === current.year)?.yearLabel ?? current.year : "全年度",
    current.field ? fieldLabel(current.exam, current.field) : "全分野",
    `${rows.length}問`,
    `${current.set}組目`,
  ].filter(Boolean).join("・");
  const fields = fieldsOf(current.exam).filter((f) => !info.specialties.some((s) => s.subject === f.key) || f.key === current.specialty);

  return (
    <ToolLayout>
      <ToolPanel className="print:hidden">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className={`${TOOL_LABEL} mb-1 block`}>試験</span>
            <select className={TOOL_INPUT} value={current.exam} onChange={(e) => isQuizExamId(e.target.value) && update({ exam: e.target.value, year: null, field: null, specialty: null })}>
              {QUIZ_EXAM_LIST.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          {info.specialties.length > 0 && (
            <label className="block">
              <span className={`${TOOL_LABEL} mb-1 block`}>専門科目の部門</span>
              <select className={TOOL_INPUT} value={current.specialty ?? ""} onChange={(e) => update({ specialty: e.target.value })}>
                {info.specialties.map((s) => <option key={s.subject} value={s.subject}>{s.label}</option>)}
              </select>
            </label>
          )}
          <label className="block">
            <span className={`${TOOL_LABEL} mb-1 block`}>年度</span>
            <select className={TOOL_INPUT} value={current.year ?? ""} onChange={(e) => update({ year: e.target.value || null })}>
              <option value="">全年度</option>
              {data?.years.map((y) => <option key={y.year} value={y.year}>{y.yearLabel}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={`${TOOL_LABEL} mb-1 block`}>分野</span>
            <select className={TOOL_INPUT} value={current.field ?? ""} onChange={(e) => update({ field: e.target.value || null })}>
              <option value="">全分野</option>
              {fields.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
          </label>
          <label className="block">
            <span className={`${TOOL_LABEL} mb-1 block`}>件数（1〜{SHEET_MAX}）</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={SHEET_MAX}
              className={TOOL_INPUT}
              value={countText}
              onChange={(e) => {
                setCountText(e.target.value);
                if (e.target.value !== "") update({ count: Number(e.target.value) });
              }}
              onBlur={() => setCountText(String(current.count))}
            />
          </label>
          <label className="block">
            <span className={`${TOOL_LABEL} mb-1 block`}>問題の組</span>
            <select className={TOOL_INPUT} value={current.set} onChange={(e) => update({ set: Number(e.target.value) })}>
              {Array.from({ length: SHEET_MAX_SET }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}組目</option>)}
            </select>
          </label>
        </div>
        {Number(countText) > SHEET_MAX && (
          <p role="status" className="mt-3 text-sm text-(--ink-body)">上限は{SHEET_MAX}問です。{SHEET_MAX}問で作ります。</p>
        )}
        <label className="mt-3 flex min-h-11 items-center gap-2 text-sm text-(--ink-body)">
          <input type="checkbox" className="focus-ring h-4 w-4" checked={printAnswers} onChange={(e) => setPrintAnswers(e.target.checked)} />
          答え合わせ用の別紙も印刷する
        </label>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button size="md" disabled={rows.length === 0} onClick={() => window.print()}>印刷する</Button>
          <Button variant="secondary" size="md" disabled={rows.length === 0} aria-pressed={showAnswers} onClick={() => setShowAnswers((v) => !v)}>
            {showAnswers ? "答えを隠す" : "画面で答えを見る"}
          </Button>
          <ButtonLink href={info.href} variant="text">演習に戻る</ButtonLink>
        </div>
        <p className="mt-2 text-px-12 text-(--ink-muted)">このページの URL を開くと、同じ組を出し直せます。</p>
      </ToolPanel>

      {error && (
        <div className="card-surface-content mt-4 p-4 text-center print:hidden">
          <p className="mb-2 text-sm font-bold text-(--color-danger)">問題データの読み込みに失敗しました</p>
          <Button variant="soft" onClick={() => setRetry((n) => n + 1)}>再読み込み</Button>
        </div>
      )}
      {!sheet && !error && <p className="mt-4 text-sm text-(--ink-muted) print:hidden">読み込み中…</p>}
      {sheet && (
        <p role="status" className="mt-4 text-sm text-(--ink-body) print:hidden">
          {rows.length === 0
            ? current.count === 0 ? "件数を1以上にしてください。" : "この条件に合う問題はありません。年度か分野を変えてください。"
            : `条件に合う${sheet.matched}問から${rows.length}問を選びました。`}
        </p>
      )}

      {rows.length > 0 && (
        <div data-print-root className="mt-4 text-sm text-(--ink-body)">
          <section aria-labelledby="sheet-questions">
            <h2 id="sheet-questions" className="font-bold text-(--ink) text-px-18">解答用紙</h2>
            <p className="mt-1 text-px-12">{summary}</p>
            <p className="mt-2 text-px-12">各問の URL を開いて問題を読み、解答欄に番号を書きます。</p>
            <p className="mt-2 text-right text-px-12">実施日<span className="inline-block w-16" />年<span className="inline-block w-8" />月<span className="inline-block w-8" />日</p>
            <table className="mt-2 w-full table-fixed border-collapse">
              <thead>
                <tr>
                  <th scope="col" className={`${CELL} w-10`}>No.</th>
                  <th scope="col" className={`${CELL} text-left`}>問題と掲載ページ</th>
                  <th scope="col" className={`${CELL} w-16 sm:w-28`}>解答欄</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ q, ref }, i) => (
                  <tr key={q.id}>
                    <td className={`${CELL} text-center`}>{i + 1}</td>
                    <td className={CELL}>
                      <span className="font-bold text-(--ink)">{ref.label}</span>
                      <a href={ref.path} className="focus-ring block break-all text-px-11 text-(--accent)">{SITE_ORIGIN}{ref.path}</a>
                    </td>
                    <td className={CELL} />
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          <section
            data-print-answers
            aria-labelledby="sheet-answers"
            className={`mt-8 ${showAnswers ? "" : "hidden"} ${printAnswers ? "print:block" : "print:hidden"}`}
          >
            <h2 id="sheet-answers" className="font-bold text-(--ink) text-px-18">答え合わせ用の別紙</h2>
            <p className="mt-1 text-px-12">{summary}</p>
            <table className="mt-2 w-full table-fixed border-collapse">
              <thead>
                <tr>
                  <th scope="col" className={`${CELL} w-10`}>No.</th>
                  <th scope="col" className={`${CELL} text-left`}>問題</th>
                  <th scope="col" className={`${CELL} w-16`}>正答</th>
                  <th scope="col" className={`${CELL} w-16`}>○×</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ q, ref }, i) => (
                  <tr key={q.id}>
                    <td className={`${CELL} text-center`}>{i + 1}</td>
                    <td className={CELL}>{ref.label}</td>
                    <td className={`${CELL} text-center font-bold text-(--ink)`}>{correctLabel(q)}</td>
                    <td className={CELL} />
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </ToolLayout>
  );
}
