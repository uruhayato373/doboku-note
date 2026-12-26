// 問題 ID から、番号の呼び方と解説ページの位置を作る（問題データを読み込まなくても出せる）。
import { examYearLabel } from "../exam-year.mjs";
import { generateHeadingId } from "../heading-id.mjs";

export type QuestionRef = { year: string; label: string; path: string };

const yearName = (year: string): string =>
  year.endsWith("-retry") ? `${examYearLabel(year.slice(0, -"-retry".length))}（再試験）` : examYearLabel(year);

const PE_SUBJECTS: Record<string, string> = {
  basic: "基礎科目",
  aptitude: "適性科目",
  construction: "専門（建設部門）",
  "water-supply": "専門（上下水道部門）",
};

export function questionRef(exam: string, id: string): QuestionRef | null {
  if (exam === "civil-1") {
    const m = /^([hr]\d{2})-([ab])-(\d+)$/.exec(id);
    if (!m) return null;
    const [, year = "", part = "", no = ""] = m;
    const n = Number(no);
    return {
      year,
      label: `${yearName(year)} 問題${part.toUpperCase()} No.${n}`,
      path: `/exam/civil-construction-1/primary/${year}-${part}#${generateHeadingId(`問題 No.${n}`)}`,
    };
  }
  if (exam === "pe-first-stage") {
    const m = /^([hr]\d{2}(?:-retry)?)-(basic|aptitude|construction|water-supply)-(.+)$/.exec(id);
    if (!m) return null;
    const [, year = "", subject = "", rest = ""] = m;
    return {
      year,
      label: `${yearName(year)} ${PE_SUBJECTS[subject]} ${rest.toUpperCase()}`,
      path: `/exam/pe-first-stage/primary/${year}-${subject}#${generateHeadingId(rest)}`,
    };
  }
  return null;
}
