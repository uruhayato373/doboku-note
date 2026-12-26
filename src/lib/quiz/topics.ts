// 記事の節から始める、同じ論点の最大 3 問。問題は中身を読んで選ぶ（語の一致だけで集めない）。
import type { QuizExamId } from "./exams";

export type QuizTopic = {
  exam: QuizExamId;
  label: string;
  /** 出題する問題。順番どおりに出す */
  ids: readonly string[];
  /** 解き終えて戻る節 */
  back: { href: string; label: string };
};

export const QUIZ_TOPICS = {
  "civil-1-compaction": {
    exam: "civil-1",
    label: "盛土の締固めの品質管理",
    ids: ["h30-b-26", "h29-b-26", "r06-a-08"],
    back: { href: "/exam/civil-construction-1/textbook/embankment#締固めの目的と品質規定方式", label: "締固めの節に戻る" },
  },
  "pe-first-concrete": {
    exam: "pe-first-stage",
    label: "コンクリートの材料と性質",
    ids: ["r08-construction-ⅲ-10", "r07-construction-ⅲ-10", "r06-construction-ⅲ-10"],
    back: { href: "/exam/pe-first-stage/guide/construction-subject#土質・構造力学・鋼構造・コンクリート-力学系12問の傾向", label: "力学系12問の節に戻る" },
  },
} as const satisfies Record<string, QuizTopic>;

export type QuizTopicId = keyof typeof QUIZ_TOPICS;

/** URL の ?topic=。知らない値と、別の試験の論点は無視する */
export function topicFromSearch(search: string, exam: string): (QuizTopic & { id: QuizTopicId }) | null {
  const id = new URLSearchParams(search).get("topic");
  if (!id || !Object.hasOwn(QUIZ_TOPICS, id)) return null;
  const topic = QUIZ_TOPICS[id as QuizTopicId];
  return topic.exam === exam ? { ...topic, id: id as QuizTopicId } : null;
}
