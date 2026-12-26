// 弱点別の復習に使う「分野」。問題 ID だけから決める（問題データを読み込まなくても数えられる）。
//  - 1級土木: 問題データに分野の項目が無いので、問題冊子の区分（問題A・問題B）まで
//  - 技術士一次: 基礎科目は 5 群、適性科目、専門科目は部門

export type QuizField = { key: string; label: string };

const PE1_BASIC_GROUPS = ["設計・計画", "情報・論理", "解析", "材料・化学・バイオ", "環境・エネルギー・技術"];

const CIVIL_FIELDS: readonly QuizField[] = [
  { key: "a", label: "問題A" },
  { key: "b", label: "問題B" },
];

const PE1_FIELDS: readonly QuizField[] = [
  ...PE1_BASIC_GROUPS.map((name, i) => ({ key: `basic-${i + 1}`, label: `基礎 ${i + 1}群 ${name}` })),
  { key: "aptitude", label: "適性科目" },
  { key: "construction", label: "専門（建設部門）" },
  { key: "water-supply", label: "専門（上下水道部門）" },
];

const FIELDS: Record<string, readonly QuizField[]> = { "civil-1": CIVIL_FIELDS, "pe-first-stage": PE1_FIELDS };

export function fieldKeyOfId(exam: string, id: string): string | null {
  if (exam === "civil-1") return /^[hr]\d{2}-([ab])-\d+$/.exec(id)?.[1] ?? null;
  if (exam === "pe-first-stage") {
    const basic = /-basic-ⅰ-([1-5])-\d+$/.exec(id);
    if (basic) return `basic-${basic[1]}`;
    return /-(aptitude|construction|water-supply)-/.exec(id)?.[1] ?? null;
  }
  return null;
}

/** 間違えた問題を分野ごとに数える。0 件の分野は返さない。並びは分野の定義順 */
export function countByField(exam: string, ids: Iterable<string>): Array<QuizField & { count: number }> {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const key = fieldKeyOfId(exam, id);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return (FIELDS[exam] ?? []).flatMap((field) => {
    const count = counts.get(field.key);
    return count ? [{ ...field, count }] : [];
  });
}

export const fieldsOf = (exam: string): readonly QuizField[] => FIELDS[exam] ?? [];

export function fieldLabel(exam: string, key: string): string {
  return FIELDS[exam]?.find((field) => field.key === key)?.label ?? key;
}
