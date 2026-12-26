// Web 演習がある試験の一覧。演習ページと練習用紙が同じ定義を読む。
export type QuizExamId = "civil-1" | "pe-first-stage";

export type QuizExam = {
  id: QuizExamId;
  label: string;
  dataUrl: string;
  href: string;
  /** 専門科目を部門で選ぶ試験だけ */
  specialties: readonly { subject: string; label: string }[];
};

export const QUIZ_EXAM_LIST: readonly QuizExam[] = [
  {
    id: "civil-1",
    label: "1級土木 第一次検定",
    dataUrl: "/quiz/civil-1.json",
    href: "/tools/kakomon-quiz",
    specialties: [],
  },
  {
    id: "pe-first-stage",
    label: "技術士第一次試験",
    dataUrl: "/quiz/pe-first-stage.json",
    href: "/tools/kakomon-quiz/pe-first-stage",
    specialties: [
      { subject: "construction", label: "建設部門" },
      { subject: "water-supply", label: "上下水道部門" },
    ],
  },
];

export const quizExam = (id: QuizExamId): QuizExam => QUIZ_EXAM_LIST.find((exam) => exam.id === id)!;

export const isQuizExamId = (value: unknown): value is QuizExamId => QUIZ_EXAM_LIST.some((exam) => exam.id === value);
