// 出題の組み立て（純粋な計算）。同じ設定なら同じ問題になるよう、乱数ではなく ID の固定の順位で選ぶ。
import { fieldKeyOfId } from "./fields";
import type { QuizQuestion } from "./types";

export const QUICK_COUNT = 3;

/** FNV-1a 32bit に仕上げの混ぜ込みを足したもの */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** 重複を除き、seed と ID で決まる順に count 件。データの並び順に左右されない */
export function pickStable(ids: Iterable<string>, count: number, seed: string): string[] {
  return [...new Set(ids)]
    .map((id) => ({ id, rank: hash(`${seed}|${id}`) }))
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, count))
    .map((item) => item.id);
}

export type Scope = {
  exam: string;
  /** null は全分野 */
  field: string | null;
  /** 部門で選ぶ科目の一覧（技術士一次の専門科目） */
  specialtySubjects: readonly string[];
  specialty: string | null;
};

/** 出題できる（正答がある）問題で、分野と部門に合うか。選んでいない部門の専門科目は入れない */
export function inQuizScope(q: Pick<QuizQuestion, "id" | "subject" | "correct">, scope: Scope): boolean {
  if (q.correct == null) return false;
  if (q.subject && scope.specialtySubjects.includes(q.subject) && q.subject !== scope.specialty) return false;
  return !scope.field || fieldKeyOfId(scope.exam, q.id) === scope.field;
}

export function quickSet(questions: readonly QuizQuestion[], scope: Scope, round: number): string[] {
  const ids = questions.filter((q) => inQuizScope(q, scope)).map((q) => q.id);
  return pickStable(ids, QUICK_COUNT, `${scope.exam}|${scope.field ?? "all"}|${round}`);
}

/** 間違えた問題（古い順の記録）から、新しい順に最大 3 問 */
export function retrySet(questions: readonly QuizQuestion[], wrongIds: Iterable<string>, scope: Scope): string[] {
  const usable = new Set(questions.filter((q) => inQuizScope(q, scope)).map((q) => q.id));
  return [...new Set(wrongIds)].reverse().filter((id) => usable.has(id)).slice(0, QUICK_COUNT);
}

/** 中断できる 3 問の組。answers は解答した問題の選択肢番号 */
export type QuickSession = { ids: string[]; answers: Record<string, number> };

export function parseSession(raw: string | null): QuickSession | null {
  try {
    const value = JSON.parse(raw ?? "null") as Partial<QuickSession> | null;
    if (!value || !Array.isArray(value.ids)) return null;
    const ids = [...new Set(value.ids.filter((id): id is string => typeof id === "string" && id !== ""))].slice(0, QUICK_COUNT);
    if (ids.length === 0) return null;
    const answers: Record<string, number> = {};
    for (const id of ids) {
      const choice = value.answers?.[id];
      if (typeof choice === "number" && Number.isInteger(choice) && choice > 0) answers[id] = choice;
    }
    return { ids, answers };
  } catch {
    return null;
  }
}

/** 問題データから消えた ID を外す。残らなければ null */
export function restoreSession(session: QuickSession, known: ReadonlySet<string>): QuickSession | null {
  const ids = session.ids.filter((id) => known.has(id));
  return ids.length > 0 ? { ids, answers: session.answers } : null;
}
