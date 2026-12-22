/**
 * treatment-compare.ts — 現職と候補先の待遇を 4 つの条件で並べる純ロジック（/tools/career-check・DN-1498）。
 *
 * 転職の可否や年収は判定しない。分かっている条件の差と、分からない条件の確かめ方、相談の前にすることを返す。
 * 選んだ条件は保存も送信もしない（計測は「結果を表示した」ことだけ。条件も結果の種類も送らない）。
 * 「わからない」のまま使える。片方でも分からない条件は差を付けず、確かめる質問へ回す。
 */
import { careerArticlePath, CAREER_NEEDS } from "@/config/career-pathways";

export type TreatmentKey = "allowance" | "overtime" | "holiday" | "transfer";
export type Side = "current" | "candidate";
export const UNKNOWN = "unknown";
/** 条件ごとに選んだ選択肢の value（options のどれか、または unknown） */
export type TreatmentInput = Readonly<Record<TreatmentKey, Readonly<Record<Side, string>>>>;

interface TreatmentCondition {
  readonly key: TreatmentKey;
  readonly label: string;
  /** 並びは働く側に有利な順の逆（先頭が最も不利）。同じ条件の中だけで比べる */
  readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
  readonly ask: Readonly<Record<Side, string>>;
}

export const TREATMENT_CONDITIONS: readonly TreatmentCondition[] = [
  {
    key: "allowance",
    label: "資格手当",
    options: [
      { value: "none", label: "つかない" },
      { value: "once", label: "合格時の一時金だけ" },
      { value: "monthly", label: "毎月つく" },
    ],
    ask: {
      current: "給与規程で、持っている資格と取得予定の資格の手当を確かめる",
      candidate: "資格手当は毎月か一時金か。何の資格に、いくら付くか",
    },
  },
  {
    key: "overtime",
    label: "残業代",
    options: [
      { value: "fixed-only", label: "固定残業代だけ（超過分の支払いが不明）" },
      { value: "fixed-plus", label: "固定残業代＋超過分も支払い" },
      { value: "actual", label: "実際の残業時間どおり" },
    ],
    ask: {
      current: "給与明細と雇用契約書で、固定残業の時間数と超過分の支払いを確かめる",
      candidate: "固定残業代は何時間分か。超えた分は別に支払われるか",
    },
  },
  {
    key: "holiday",
    label: "休日",
    options: [
      { value: "less", label: "週1日が多い" },
      { value: "some", label: "土曜出勤が月に何度かある" },
      { value: "full", label: "毎週2日休める" },
    ],
    ask: {
      current: "直近3か月の出勤簿で、実際に休めた日数を数える",
      candidate: "年間休日の日数と、土曜出勤の頻度、代休を実際に取れているか",
    },
  },
  {
    key: "transfer",
    label: "転勤の範囲",
    options: [
      { value: "nationwide", label: "全国" },
      { value: "region", label: "近隣の県まで" },
      { value: "local", label: "自宅から通える範囲" },
    ],
    ask: {
      current: "就業規則と雇用契約書で、転勤と長期出張の範囲を確かめる",
      candidate: "配属先の決まり方と、転勤・長期出張の範囲。断れるか",
    },
  },
];

export const EMPTY_TREATMENT: TreatmentInput = {
  allowance: { current: UNKNOWN, candidate: UNKNOWN },
  overtime: { current: UNKNOWN, candidate: UNKNOWN },
  holiday: { current: UNKNOWN, candidate: UNKNOWN },
  transfer: { current: UNKNOWN, candidate: UNKNOWN },
};

export interface TreatmentResult {
  readonly better: readonly string[];
  readonly worse: readonly string[];
  readonly same: readonly string[];
  readonly ask: Readonly<Record<Side, readonly string[]>>;
  readonly headline: string;
  readonly advice: string;
}

/** 現職と候補先を比べる。どの組合せ（全部わからないを含む）でも結果を返す。 */
export function compareTreatment(input: TreatmentInput): TreatmentResult {
  const better: string[] = [];
  const worse: string[] = [];
  const same: string[] = [];
  const ask: Record<Side, string[]> = { current: [], candidate: [] };
  for (const c of TREATMENT_CONDITIONS) {
    const rank = (side: Side) => c.options.findIndex((o) => o.value === input[c.key][side]);
    const [now, next] = [rank("current"), rank("candidate")];
    if (now < 0) ask.current.push(c.ask.current);
    if (next < 0) ask.candidate.push(c.ask.candidate);
    if (now < 0 || next < 0) continue;
    (next > now ? better : next < now ? worse : same).push(c.label);
  }
  return { better, worse, same, ask, ...adviceFor(better.length, worse.length, same.length) };
}

function adviceFor(better: number, worse: number, same: number): { headline: string; advice: string } {
  if (better + worse + same === 0) {
    return {
      headline: "まだ比べられる条件がありません",
      advice: "先に下の質問で現職の条件を確かめてください。手元の書類で分かることが多く、相談や登録はその後で足ります。",
    };
  }
  if (better === 0) {
    return {
      headline: "比べた範囲では、候補先が良くなる条件はありません",
      advice: "いま急いで相談する理由は、この4つの条件からは見つかりません。仕事の内容や役割など、ほかに変えたいことがあるかを先に整理してください。",
    };
  }
  if (worse > 0) {
    return {
      headline: "良くなる条件と、悪くなる条件があります",
      advice: "譲れない条件を1つ決めてから相談してください。悪くなる条件は、入社前に書面で確かめられるかを聞きます。",
    };
  }
  return {
    headline: "比べた範囲では、候補先のほうが良い条件があります",
    advice: "良くなる条件が労働条件通知書に書かれるかを確かめてください。確かめる手段が求人票だけなら、相談先を通して聞く価値があります。",
  };
}

/** 結果のあとに読む記事（比較記事が先頭）。 */
export const TREATMENT_READS = [
  { href: careerArticlePath(CAREER_NEEDS["service-choice"].pillarSlug), label: "agent-comparison", title: CAREER_NEEDS["service-choice"].nextStepTitle, reason: CAREER_NEEDS["service-choice"].nextStepReason },
  { href: careerArticlePath(CAREER_NEEDS.pay.pillarSlug), label: "pay", title: CAREER_NEEDS.pay.nextStepTitle, reason: CAREER_NEEDS.pay.nextStepReason },
] as const;
