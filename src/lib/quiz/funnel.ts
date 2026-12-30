export const QUIZ_FUNNEL_EVENTS = [
  "quiz_start",
  "quiz_complete",
  "review_start",
  "note_cta_click",
  "quiz_second_complete",
  "written_guide_click",
  "quiz_first_answer",
] as const;

export type QuizFunnelAction = (typeof QUIZ_FUNNEL_EVENTS)[number];
export type QuizFunnelMode = "year" | "subject" | "random" | "review" | "quick" | "topic";
type QuizFunnelPlacement = "quiz_menu" | "quiz_result";

export type QuizFunnelContext = {
  exam: string;
  placement: QuizFunnelPlacement;
  mode: QuizFunnelMode;
};

/**
 * GA4へ渡すquizイベントを列挙値だけで組み立てる。
 * 自由入力・メール・LINE ID・購入者IDを受け取る引数を持たせない。
 */
export function buildQuizFunnelEvent(action: QuizFunnelAction, context: QuizFunnelContext) {
  return {
    action,
    category: "quiz",
    label: `${context.exam}:${context.placement}:${context.mode}`,
    params: {
      exam: context.exam,
      placement: context.placement,
      mode: context.mode,
      cta_placement: context.placement,
    },
  };
}
