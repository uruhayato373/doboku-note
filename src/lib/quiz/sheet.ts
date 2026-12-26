// 練習用紙の条件と出題の組み立て（純粋な計算）。URL に入れるのは出題の条件だけ。
import { isQuizExamId, quizExam, type QuizExamId } from "./exams";
import { fieldsOf } from "./fields";
import { inQuizScope, pickStable } from "./select";
import type { QuizQuestion } from "./types";

export const SHEET_MAX = 50;
/** @public tests/quiz-study-tools.test.mjs が直接試す */
export const SHEET_DEFAULT = 10;
export const SHEET_MAX_SET = 99;

export type SheetConditions = {
  exam: QuizExamId;
  /** null は全年度 */
  year: string | null;
  field: string | null;
  specialty: string | null;
  count: number;
  /** 同じ条件で別の組にするための番号 */
  set: number;
};

const clamp = (raw: string | null, fallback: number, max: number): number => {
  if (raw === null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isInteger(n) ? Math.min(Math.max(n, 0), max) : fallback;
};

export function parseSheetQuery(search: string): SheetConditions {
  const q = new URLSearchParams(search);
  const rawExam = q.get("exam");
  const exam: QuizExamId = isQuizExamId(rawExam) ? rawExam : "civil-1";
  const specialties = quizExam(exam).specialties;
  const specialty = specialties.find((s) => s.subject === q.get("sp"))?.subject ?? specialties[0]?.subject ?? null;
  const year = /^[hr]\d{2}(-retry)?$/.test(q.get("year") ?? "") ? q.get("year") : null;
  let field = fieldsOf(exam).find((f) => f.key === q.get("field"))?.key ?? null;
  // 選んでいない部門の専門科目は分野にできない
  if (field && specialties.some((s) => s.subject === field) && field !== specialty) field = null;
  return {
    exam,
    year,
    field,
    specialty,
    count: clamp(q.get("n"), SHEET_DEFAULT, SHEET_MAX),
    set: Math.max(1, clamp(q.get("set"), 1, SHEET_MAX_SET)),
  };
}

export function sheetQuery(c: SheetConditions): string {
  const q = new URLSearchParams({ exam: c.exam });
  if (c.year) q.set("year", c.year);
  if (c.field) q.set("field", c.field);
  if (c.specialty) q.set("sp", c.specialty);
  q.set("n", String(c.count));
  q.set("set", String(c.set));
  return `?${q.toString()}`;
}

/** 条件に合う問題数（matched）と、選んだ問題（データの並び順＝年度の新しい順とは限らないので呼び出し側で並べない） */
export function buildSheet(questions: readonly QuizQuestion[], c: SheetConditions): { matched: number; ids: string[] } {
  const scope = {
    exam: c.exam,
    field: c.field,
    specialty: c.specialty,
    specialtySubjects: quizExam(c.exam).specialties.map((s) => s.subject),
  };
  const pool = questions.filter((q) => (!c.year || q.year === c.year) && inQuizScope(q, scope));
  const picked = pickStable(pool.map((q) => q.id), c.count, `sheet|${c.exam}|${c.set}`);
  const byNumber = new Intl.Collator("ja", { numeric: true });
  return { matched: pool.length, ids: picked.sort((a, b) => byNumber.compare(a, b)) };
}
