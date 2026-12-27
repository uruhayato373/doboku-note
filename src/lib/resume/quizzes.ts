import { QUIZ_EXAM_LIST } from '@/lib/quiz/exams';

/** 演習の試験 ID と資格（categories.json の slug） */
const CATEGORY: Record<string, string> = { 'civil-1': 'civil-construction-1', 'pe-first-stage': 'pe-first-stage' };

/** 途中で止めた演習を「前回の続き」に出す試験。category を渡すとその資格だけ */
export function resumeQuizzes(category?: string) {
  return QUIZ_EXAM_LIST.filter((exam) => !category || CATEGORY[exam.id] === category).map((exam) => ({ exam: exam.id, label: exam.label, href: exam.href }));
}
