// 択一の結果画面から進める、記述の無料解説（公開中の記事だけ。tests/quiz-review.test.mjs が実在と公開を確かめる）。

export type WrittenGuide = { href: string; title: string; description: string };

const CIVIL_1: readonly WrittenGuide[] = [
  {
    href: "/exam/civil-construction-1/secondary/getting-started",
    title: "第二次検定の準備の始め方",
    description: "一次のあと、何から手を付けるか",
  },
  {
    href: "/exam/civil-construction-1/secondary/experience-writing-guide",
    title: "施工経験記述の出題傾向と対策",
    description: "問われ方と書き方の組み立て",
  },
  {
    href: "/exam/civil-construction-1/secondary/experience-writing-examples",
    title: "施工経験記述の改善例",
    description: "落ちやすい書き方と直し方を例で確認",
  },
];

const PE_CONSTRUCTION: readonly WrittenGuide[] = [
  {
    href: "/exam/pe-construction/guide/required-essay",
    title: "二次試験 建設部門 必須科目Iの書き方",
    description: "設問の構造と字数配分",
  },
  {
    href: "/exam/pe-construction/guide/hissu-kamoku-kaitourei",
    title: "必須科目Iの解答例の使い方",
    description: "模範解答から論述の型を学ぶ",
  },
];

const PE_WATER_SUPPLY: readonly WrittenGuide[] = [
  {
    href: "/exam/pe-water-supply/guide/hissu-kamoku",
    title: "二次試験 上下水道部門 必須科目Iの取り組み方",
    description: "課題・解決策・リスク・倫理の組み立て",
  },
];

export function writtenGuidesFor(exam: string, specialty: string | null): readonly WrittenGuide[] {
  if (exam === "civil-1") return CIVIL_1;
  if (exam === "pe-first-stage") return specialty === "water-supply" ? PE_WATER_SUPPLY : PE_CONSTRUCTION;
  return [];
}
