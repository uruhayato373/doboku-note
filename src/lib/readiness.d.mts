export type CourseKey = 'civil' | 'pe';
export type Step = { id: string; label: string; href: string };
export type Unit = Step & { question: string; choices: string[]; answer: number; why: string };
export const COURSES: Record<CourseKey, { qualification: string; units: Unit[]; writing: Step; practice: Step }>;
export function diagnose(course: CourseKey, input: { learned?: string[]; answers?: Record<string, number | undefined>; written?: boolean }): {
  next: Step;
  reason: string;
  units: { id: string; label: string; result: 'correct' | 'wrong' | 'unanswered'; learned: boolean }[];
};
